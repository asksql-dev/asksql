/**
 * Job: Archive Old Events
 * Runs every hour — moves completed/failed events older than 30 days to archive.
 */

import type { JobMeta, JobFn } from "../types.js";
import { archiveOldEvents } from "../../events/operations.js";

export const jobMeta: JobMeta = {
  code: "ARCHIVE_OLD_EVENTS",
  name: "Archive Old Events",
  description: "Moves completed/failed events older than 30 days to the archive table.",
  groupCode: "MAINTENANCE",
  defaultIntervalSeconds: 3600,
  defaultTimeoutSeconds: 120,
};

export const execute: JobFn = async (ctx) => {
  const archived = await archiveOldEvents();
  if (archived > 0) {
    await ctx.log("INFO", `Archived ${archived} old event(s)`);
  }
  return {
    recordsProcessed: archived,
    outputMessage: archived > 0 ? `Archived ${archived} event(s)` : "No events to archive",
  };
};
