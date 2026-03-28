/**
 * Event Dispatcher
 *
 * Enqueue events, process batches with FOR UPDATE SKIP LOCKED,
 * parallel execution via Promise.allSettled, exponential backoff retries.
 */

import { eq, and, sql, inArray } from "drizzle-orm";
import { db } from "../db/index.js";
import * as schema from "../db/schema.js";
import { EventStatus, type EventQueueRow, type EventProcessResult } from "./types.js";
import { routeEvent } from "./handler-registry.js";

// Cache event types — they rarely change (schema-defined)
let eventTypeCache: Map<string, (typeof schema.eventType.$inferSelect)> | null = null;

async function getEventTypeMap() {
  if (!eventTypeCache) {
    const allEventTypes = await db.select().from(schema.eventType);
    eventTypeCache = new Map(allEventTypes.map((et) => [et.event_type_id.toString(), et]));
  }
  return eventTypeCache;
}

/**
 * Enqueue a new event for async processing.
 */
export async function enqueueEvent(
  eventTypeCode: string,
  payload: Record<string, unknown> | string,
  createdBy = "SYSTEM",
  parentEventQueueId?: bigint,
): Promise<void> {
  const [evtType] = await db
    .select()
    .from(schema.eventType)
    .where(
      and(
        eq(schema.eventType.event_type_code, eventTypeCode),
        eq(schema.eventType.is_active, "Y"),
      ),
    )
    .limit(1);

  if (!evtType) {
    throw new Error(`Event type not found or inactive: ${eventTypeCode}`);
  }

  await db.insert(schema.eventQueue).values({
    event_type_id: evtType.event_type_id,
    event_status: EventStatus.RECEIVED,
    event_payload: typeof payload === "string" ? payload : JSON.stringify(payload),
    parent_event_queue_id: parentEventQueueId ?? null,
    created_by: createdBy,
    updated_by: createdBy,
  });
}

/**
 * Claim and process a batch of events.
 * Uses FOR UPDATE SKIP LOCKED for distributed safety.
 */
export async function processEventBatch(maxCount: number): Promise<EventProcessResult[]> {
  // Step 1: Batch-claim events atomically
  const claimResult = await db.execute(sql`
    UPDATE ask.ask_evt_q
    SET event_status = ${EventStatus.PROCESSING},
        processing_started_at = NOW(),
        updated_at = NOW(),
        updated_by = 'EVENT_PROCESSOR'
    WHERE event_queue_id IN (
      SELECT event_queue_id
      FROM ask.ask_evt_q
      WHERE event_status = ${EventStatus.RECEIVED}
        AND (next_retry_at IS NULL OR next_retry_at <= NOW())
      ORDER BY received_at ASC
      LIMIT ${maxCount}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING event_queue_id
  `);

  if (!claimResult || claimResult.length === 0) {
    return [];
  }

  const claimedIds = claimResult.map(
    (row) => BigInt((row as Record<string, unknown>).event_queue_id as string),
  );

  // Step 2: Get event types from cache (rarely changes)
  const eventTypeById = await getEventTypeMap();

  // Step 3: Re-read claimed events
  const claimedEvents = await db
    .select()
    .from(schema.eventQueue)
    .where(inArray(schema.eventQueue.event_queue_id, claimedIds));

  // Step 4: Process all events in parallel
  const results = await Promise.allSettled(
    claimedEvents.map((eventRow) =>
      processSingleEvent(eventRow as unknown as EventQueueRow, eventTypeById),
    ),
  );

  return results.map((r) =>
    r.status === "fulfilled"
      ? r.value
      : { processed: true, status: EventStatus.FAILED, error: String(r.reason) },
  );
}

/**
 * Process a single event — route to handler, handle success/failure/retry.
 */
async function processSingleEvent(
  eventRow: EventQueueRow,
  eventTypeCache: Map<string, typeof schema.eventType.$inferSelect>,
): Promise<EventProcessResult> {
  const eventQueueId = eventRow.event_queue_id;
  const evtType = eventTypeCache.get(eventRow.event_type_id.toString());

  if (!evtType) {
    await db
      .update(schema.eventQueue)
      .set({
        event_status: EventStatus.FAILED,
        error_message: `Event type ID ${eventRow.event_type_id} not found`,
        processed_at: new Date(),
        updated_at: new Date(),
        updated_by: "EVENT_PROCESSOR",
      })
      .where(eq(schema.eventQueue.event_queue_id, eventQueueId));

    return { processed: true, eventId: eventQueueId.toString(), status: EventStatus.FAILED, error: "Event type not found" };
  }

  try {
    const result = await routeEvent(eventRow, evtType.event_type_code);
    const processingMessage = typeof result === "string" ? result : null;

    await db
      .update(schema.eventQueue)
      .set({
        event_status: EventStatus.PROCESSED,
        processing_message: processingMessage,
        processed_at: new Date(),
        updated_at: new Date(),
        updated_by: "EVENT_PROCESSOR",
      })
      .where(eq(schema.eventQueue.event_queue_id, eventQueueId));

    console.log(`[EVENT] ${evtType.event_type_code} #${eventQueueId} → PROCESSED${processingMessage ? ` — ${processingMessage}` : ""}`);
    return { processed: true, eventId: eventQueueId.toString(), eventTypeCode: evtType.event_type_code, status: EventStatus.PROCESSED };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const currentRetry = eventRow.retry_count;
    const maxRetries = evtType.max_retry_count;

    if (currentRetry + 1 >= maxRetries) {
      // Dead letter — max retries exceeded
      console.error(`[EVENT] ${evtType.event_type_code} #${eventQueueId} → FAILED (${currentRetry + 1} retries): ${errorMessage}`);
      await db
        .update(schema.eventQueue)
        .set({
          event_status: EventStatus.FAILED,
          error_message: errorMessage,
          retry_count: currentRetry + 1,
          processed_at: new Date(),
          updated_at: new Date(),
          updated_by: "EVENT_PROCESSOR",
        })
        .where(eq(schema.eventQueue.event_queue_id, eventQueueId));

      return { processed: true, eventId: eventQueueId.toString(), eventTypeCode: evtType.event_type_code, status: EventStatus.FAILED, error: `Permanently failed after ${currentRetry + 1} attempts: ${errorMessage}` };
    } else {
      // Retry with exponential backoff: 2^retry minutes
      console.warn(`[EVENT] ${evtType.event_type_code} #${eventQueueId} → RETRY ${currentRetry + 1}/${maxRetries}: ${errorMessage}`);
      await db.execute(sql`
        UPDATE ask.ask_evt_q
        SET event_status = ${EventStatus.RECEIVED},
            error_message = ${errorMessage},
            retry_count = ${currentRetry + 1},
            next_retry_at = NOW() + (INTERVAL '1 minute' * POWER(2, ${currentRetry + 1})),
            processing_started_at = NULL,
            updated_at = NOW(),
            updated_by = 'EVENT_PROCESSOR'
        WHERE event_queue_id = ${eventQueueId}
      `);

      return { processed: true, eventId: eventQueueId.toString(), eventTypeCode: evtType.event_type_code, status: "RETRYING", error: `Retry ${currentRetry + 1}/${maxRetries}: ${errorMessage}` };
    }
  }
}
