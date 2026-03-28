/**
 * Scheduler Setup
 *
 * Registers all AskSQL jobs and starts the scheduler engine.
 */

import { registerJob } from "./registry.js";
import { startScheduler } from "./engine.js";
import * as processEventQueue from "./jobs/process-event-queue.js";
import * as recoverStalledEvents from "./jobs/recover-stalled-events.js";
import * as archiveOldEvents from "./jobs/archive-old-events.js";
import * as refreshCatalog from "./jobs/refresh-catalog.js";
import * as collectSamples from "./jobs/collect-samples.js";
import * as refreshLlmContext from "./jobs/refresh-llm-context.js";
import * as aggregateTokenUsage from "./jobs/aggregate-token-usage.js";

export async function setupScheduler(): Promise<void> {
  // Register all jobs
  registerJob({ meta: processEventQueue.jobMeta, execute: processEventQueue.execute });
  registerJob({ meta: recoverStalledEvents.jobMeta, execute: recoverStalledEvents.execute });
  registerJob({ meta: archiveOldEvents.jobMeta, execute: archiveOldEvents.execute });
  registerJob({ meta: refreshCatalog.jobMeta, execute: refreshCatalog.execute });
  registerJob({ meta: collectSamples.jobMeta, execute: collectSamples.execute });
  registerJob({ meta: refreshLlmContext.jobMeta, execute: refreshLlmContext.execute });
  registerJob({ meta: aggregateTokenUsage.jobMeta, execute: aggregateTokenUsage.execute });

  // Start the engine
  await startScheduler();
}
