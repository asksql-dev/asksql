/**
 * Event Queue Operations
 *
 * Stall recovery: Reset events stuck in PROCESSING for >10 minutes.
 * Archival: Move old completed/failed events to archive table.
 */

import { sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { EventStatus } from "./types.js";

/**
 * Recover stalled events — events stuck in PROCESSING beyond threshold.
 * Resets to RECEIVED with incremented retry count + exponential backoff.
 */
export async function recoverStalledEvents(): Promise<number> {
  const thresholdMinutes = Number(process.env.STALLED_EVENTS_RECOVER_THRESHOLD ?? 10);

  const result = await db.execute(sql`
    UPDATE ask.ask_evt_q
    SET event_status = ${EventStatus.RECEIVED},
        retry_count = retry_count + 1,
        next_retry_at = NOW() + (INTERVAL '1 minute' * POWER(2, retry_count + 1)),
        error_message = ${"Stalled event recovered — worker did not complete within " + thresholdMinutes + " minute timeout"},
        processing_started_at = NULL,
        updated_at = NOW(),
        updated_by = 'STALL_RECOVERY'
    WHERE event_status = ${EventStatus.PROCESSING}
      AND processing_started_at < NOW() - (${thresholdMinutes} || ' minutes')::INTERVAL
  `);

  const count = Number((result as unknown as { count: number }).count ?? 0);
  if (count > 0) {
    console.log(`[STALL_RECOVERY] Recovered ${count} stalled event(s)`);
  }
  return count;
}

/**
 * Archive old events — move completed/failed events to archive table.
 * Two-step process to prevent orphans:
 * 1. INSERT INTO archive (ON CONFLICT DO NOTHING)
 * 2. DELETE from active queue only for confirmed archived rows
 */
export async function archiveOldEvents(): Promise<number> {
  const agingDays = Number(process.env.EVENT_ARCHIVE_AGING_DAYS ?? 30);

  // Step 1: Copy to archive
  await db.execute(sql`
    INSERT INTO ask.ask_evt_q_arch (
      event_queue_id, event_type_id, event_status, event_payload, received_at,
      processing_started_at, processed_at, retry_count, next_retry_at, error_message,
      parent_event_queue_id, archived_at, created_at, created_by, updated_at, updated_by
    )
    SELECT
      event_queue_id, event_type_id, event_status, event_payload, received_at,
      processing_started_at, processed_at, retry_count, next_retry_at, error_message,
      parent_event_queue_id, NOW(), created_at, created_by, updated_at, updated_by
    FROM ask.ask_evt_q
    WHERE event_status IN (${EventStatus.PROCESSED}, ${EventStatus.FAILED})
      AND COALESCE(processed_at, received_at) < NOW() - (${agingDays} || ' days')::INTERVAL
    ON CONFLICT (event_queue_id) DO NOTHING
  `);

  // Step 2: Delete only confirmed archived rows
  const deleteResult = await db.execute(sql`
    DELETE FROM ask.ask_evt_q
    WHERE event_status IN (${EventStatus.PROCESSED}, ${EventStatus.FAILED})
      AND COALESCE(processed_at, received_at) < NOW() - (${agingDays} || ' days')::INTERVAL
      AND event_queue_id IN (
        SELECT event_queue_id FROM ask.ask_evt_q_arch
        WHERE archived_at >= NOW() - INTERVAL '2 days'
      )
  `);

  const count = Number((deleteResult as any).count ?? 0);
  if (count > 0) {
    console.log(`[ARCHIVAL] Archived ${count} event(s) older than ${agingDays} days`);
  }
  return count;
}
