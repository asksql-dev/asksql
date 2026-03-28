/**
 * Job: Recover Stalled Events
 * Runs every 5 minutes — resets events stuck in PROCESSING beyond threshold.
 */

import type { JobMeta, JobFn } from "../types.js";
import { recoverStalledEvents } from "../../events/operations.js";

export const jobMeta: JobMeta = {
  code: "RECOVER_STALLED_EVENTS",
  name: "Recover Stalled Events",
  description: "Resets events stuck in PROCESSING for more than 10 minutes.",
  groupCode: "MAINTENANCE",
  defaultIntervalSeconds: 300,
  defaultTimeoutSeconds: 30,
};

export const execute: JobFn = async (ctx) => {
  const recovered = await recoverStalledEvents();
  if (recovered > 0) {
    await ctx.log("WARN", `Recovered ${recovered} stalled event(s)`);
  }
  return {
    recordsProcessed: recovered,
    outputMessage: recovered > 0 ? `Recovered ${recovered} stalled event(s)` : "No stalled events",
  };
};
