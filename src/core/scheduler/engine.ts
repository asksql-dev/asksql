/**
 * Scheduler Engine
 *
 * 5-second tick loop, FOR UPDATE SKIP LOCKED for distributed safety,
 * Promise.race timeout, graceful shutdown, structured logging.
 */

import { eq, sql } from "drizzle-orm";
import { db, queryClient } from "../db/index.js";
import * as schema from "../db/schema.js";
import { getJob, syncJobsToDb } from "./registry.js";
import type { JobContext } from "./types.js";

let tickTimer: ReturnType<typeof setInterval> | null = null;
let activeJobs = 0;
let shuttingDown = false;

const TICK_INTERVAL_MS = (Number(process.env.SCHEDULER_TICK_LOOP_DURATION ?? 5)) * 1000;

/**
 * Start the scheduler — sync jobs to DB, start tick loop, set up shutdown.
 */
export async function startScheduler(): Promise<void> {
  await syncJobsToDb();

  tickTimer = setInterval(() => {
    if (!shuttingDown) tick().catch(console.error);
  }, TICK_INTERVAL_MS);

  // No SIGINT/SIGTERM here — server handles shutdown and calls stopScheduler()

  console.log(`[SCHEDULER] Started — tick every ${TICK_INTERVAL_MS / 1000}s`);
}

/**
 * Stop the scheduler (for embedding in server process).
 */
export function stopScheduler(): void {
  shuttingDown = true;
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

/**
 * Single tick — claim due jobs and execute them.
 */
async function tick(): Promise<void> {
  // Claim due jobs atomically using FOR UPDATE SKIP LOCKED
  // Immediately advance next_run_at to prevent pile-up
  const dueJobs = await db.execute(sql`
    UPDATE ask.ask_sched_job
    SET next_run_at = NOW() + (interval_seconds || ' seconds')::INTERVAL,
        updated_at = NOW(),
        updated_by = 'SCHEDULER'
    WHERE scheduler_job_id IN (
      SELECT scheduler_job_id
      FROM ask.ask_sched_job
      WHERE is_enabled = 'Y'
        AND next_run_at IS NOT NULL
        AND next_run_at <= NOW()
      FOR UPDATE SKIP LOCKED
    )
    RETURNING scheduler_job_id, scheduler_job_code, timeout_seconds
  `);

  if (!dueJobs || dueJobs.length === 0) return;

  // Fire-and-forget concurrent execution
  for (const row of dueJobs) {
    const r = row as Record<string, unknown>;
    const jobId = BigInt(r.scheduler_job_id as string);
    const jobCode = r.scheduler_job_code as string;
    const timeoutSeconds = Number(r.timeout_seconds ?? 300);

    executeJob(jobId, jobCode, timeoutSeconds).catch((err) => {
      console.error(`[SCHEDULER] Unexpected error in job ${jobCode}:`, err);
    });
  }
}

/**
 * Execute a single job with timeout protection.
 */
async function executeJob(jobId: bigint, jobCode: string, timeoutSeconds: number): Promise<void> {
  const registeredJob = getJob(jobCode);
  if (!registeredJob) {
    console.error(`[SCHEDULER] Job '${jobCode}' not found in registry — skipping`);
    return;
  }

  activeJobs++;
  let sequenceNumber = 0;

  // Create RUNNING record
  const [runRow] = await db
    .insert(schema.schedulerJobRun)
    .values({
      scheduler_job_id: jobId,
      scheduler_job_status_code: "RUNNING",
      triggered_by: "SCHEDULER",
      created_by: "SCHEDULER",
      updated_by: "SCHEDULER",
    })
    .returning({ id: schema.schedulerJobRun.scheduler_job_run_id });

  const runId = runRow.id;
  const startTime = Date.now();

  // Create job context with structured logging
  const ctx: JobContext = {
    jobRunId: runId,
    jobCode,
    log: async (level, message) => {
      sequenceNumber++;
      await db.insert(schema.schedulerJobRunDetail).values({
        scheduler_job_run_id: runId,
        sequence_number: sequenceNumber,
        log_level: level,
        log_message: message,
        created_by: "SCHEDULER",
        updated_by: "SCHEDULER",
      });
    },
  };

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    // Execute with Promise.race timeout
    const result = await Promise.race([
      registeredJob.execute(ctx),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error(`Job timed out after ${timeoutSeconds}s`)),
          timeoutSeconds * 1000,
        );
      }),
    ]);

    // Mark COMPLETED
    await db
      .update(schema.schedulerJobRun)
      .set({
        scheduler_job_status_code: "COMPLETED",
        completed_at: new Date(),
        duration_ms: Date.now() - startTime,
        records_processed: result.recordsProcessed,
        output_message: result.outputMessage,
        updated_at: new Date(),
        updated_by: "SCHEDULER",
      })
      .where(eq(schema.schedulerJobRun.scheduler_job_run_id, runId));
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const isTimeout = errorMessage.includes("timed out");

    // Mark FAILED or TIMED_OUT
    await db
      .update(schema.schedulerJobRun)
      .set({
        scheduler_job_status_code: isTimeout ? "TIMED_OUT" : "FAILED",
        completed_at: new Date(),
        duration_ms: Date.now() - startTime,
        error_message: errorMessage,
        updated_at: new Date(),
        updated_by: "SCHEDULER",
      })
      .where(eq(schema.schedulerJobRun.scheduler_job_run_id, runId));

    console.error(`[SCHEDULER] Job ${jobCode} ${isTimeout ? "TIMED_OUT" : "FAILED"}: ${errorMessage}`);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    activeJobs--;
  }
}
