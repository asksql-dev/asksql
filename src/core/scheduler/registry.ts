/**
 * Job Registry
 *
 * Register jobs at startup, sync to database.
 * Preserves admin overrides (interval, timeout, enabled) across restarts.
 */

import { eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import * as schema from "../db/schema.js";
import type { RegisteredJob } from "./types.js";

const jobs = new Map<string, RegisteredJob>();

export function registerJob(job: RegisteredJob): void {
  jobs.set(job.meta.code, job);
}

export function getJob(code: string): RegisteredJob | undefined {
  return jobs.get(code);
}

export function getRegisteredJobs(): RegisteredJob[] {
  return [...jobs.values()];
}

/**
 * Sync registered jobs to the database.
 * - New jobs: inserted with defaults
 * - Existing jobs: metadata updated, admin overrides preserved
 */
export async function syncJobsToDb(): Promise<void> {
  // Load job groups
  const groups = await db.select().from(schema.schedulerJobGroup);
  const groupByCode = new Map(groups.map((g) => [g.scheduler_job_group_code, g.scheduler_job_group_id]));

  for (const job of jobs.values()) {
    const groupId = groupByCode.get(job.meta.groupCode);
    if (!groupId) {
      console.warn(`[SCHEDULER] Job group '${job.meta.groupCode}' not found for job '${job.meta.code}' — skipping`);
      continue;
    }

    const [existing] = await db
      .select({ id: schema.schedulerJob.scheduler_job_id })
      .from(schema.schedulerJob)
      .where(eq(schema.schedulerJob.scheduler_job_code, job.meta.code))
      .limit(1);

    if (existing) {
      // Update metadata only — preserve admin overrides (interval, timeout, enabled, next_run_at)
      await db
        .update(schema.schedulerJob)
        .set({
          scheduler_job_name: job.meta.name,
          scheduler_job_description: job.meta.description,
          scheduler_job_group_id: groupId,
          updated_at: new Date(),
          updated_by: "SCHEDULER_SYNC",
        })
        .where(eq(schema.schedulerJob.scheduler_job_id, existing.id));
    } else {
      // New job — insert with defaults
      await db.insert(schema.schedulerJob).values({
        scheduler_job_code: job.meta.code,
        scheduler_job_name: job.meta.name,
        scheduler_job_description: job.meta.description,
        scheduler_job_group_id: groupId,
        interval_seconds: job.meta.defaultIntervalSeconds,
        timeout_seconds: job.meta.defaultTimeoutSeconds,
        is_enabled: "Y",
        next_run_at: sql`NOW()`,
        created_by: "SCHEDULER_SYNC",
        updated_by: "SCHEDULER_SYNC",
      });
    }
  }

  console.log(`[SCHEDULER] Synced ${jobs.size} job(s) to database`);
}
