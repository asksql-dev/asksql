/**
 * Event Queue Types
 */

export const EventStatus = {
  RECEIVED: "RECEIVED",
  PROCESSING: "PROCESSING",
  PROCESSED: "PROCESSED",
  FAILED: "FAILED",
} as const;

export type EventStatusValue = (typeof EventStatus)[keyof typeof EventStatus];

export interface EventQueueRow {
  event_queue_id: bigint;
  event_type_id: bigint;
  event_status: string;
  event_payload: string | null;
  received_at: Date;
  processing_started_at: Date | null;
  processed_at: Date | null;
  retry_count: number;
  next_retry_at: Date | null;
  error_message: string | null;
  parent_event_queue_id: bigint | null;
}

export type EventHandler = (
  event: EventQueueRow,
  eventTypeCode: string,
) => Promise<string | void>;

export interface EventProcessResult {
  processed: boolean;
  eventId?: string;
  eventTypeCode?: string;
  status?: string;
  error?: string;
}
