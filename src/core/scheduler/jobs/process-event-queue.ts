/**
 * Job: Process Event Queue
 * Runs every 10 seconds — processes up to 50 pending events per tick.
 */

import type { JobMeta, JobFn } from "../types.js";
import { processEventBatch } from "../../events/dispatcher.js";

export const jobMeta: JobMeta = {
  code: "PROCESS_EVENT_QUEUE",
  name: "Process Event Queue",
  description: "Processes pending events from the event queue (up to 50 per tick).",
  groupCode: "MAINTENANCE",
  defaultIntervalSeconds: 10,
  defaultTimeoutSeconds: 30,
};

export const execute: JobFn = async (ctx) => {
  const results = await processEventBatch(50);

  for (const result of results) {
    if (result.processed) {
      const level = result.status === "FAILED" ? "WARN" : "INFO";
      await ctx.log(level, `Event ${result.eventId}: ${result.eventTypeCode} → ${result.status}${result.error ? ` (${result.error})` : ""}`);
    }
  }

  const processed = results.filter((r) => r.processed).length;
  return {
    recordsProcessed: processed,
    outputMessage: processed > 0 ? `Processed ${processed} event(s)` : "No pending events",
  };
};
