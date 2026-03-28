/**
 * Event Handler Registry
 *
 * Map-based dispatch: eventTypeCode → handler function.
 * Register handlers at startup, route events during processing.
 */

import type { EventHandler, EventQueueRow } from "./types.js";
import { processQueryComplete } from "./handlers/query-complete.js";
import { processSqlErrorLearned } from "./handlers/sql-error-learned.js";
const eventHandlers = new Map<string, EventHandler>();

// Register built-in handlers
eventHandlers.set("QUERY_COMPLETE", processQueryComplete);
eventHandlers.set("SQL_ERROR_LEARNED", processSqlErrorLearned);

export function registerEventHandler(eventTypeCode: string, handler: EventHandler): void {
  eventHandlers.set(eventTypeCode, handler);
}

export async function routeEvent(event: EventQueueRow, eventTypeCode: string): Promise<string | void> {
  const handler = eventHandlers.get(eventTypeCode);
  if (!handler) {
    throw new Error(`No handler registered for event type: ${eventTypeCode}`);
  }
  return handler(event, eventTypeCode);
}

export function hasHandler(eventTypeCode: string): boolean {
  return eventHandlers.has(eventTypeCode);
}

export function getRegisteredEventTypes(): string[] {
  return [...eventHandlers.keys()];
}
