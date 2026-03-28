/**
 * Scheduler Types
 */

export interface JobMeta {
  code: string;
  name: string;
  description: string;
  groupCode: string;
  defaultIntervalSeconds: number;
  defaultTimeoutSeconds: number;
}

export interface JobContext {
  jobRunId: bigint;
  jobCode: string;
  log: (level: "INFO" | "WARN" | "ERROR", message: string) => Promise<void>;
}

export interface JobResult {
  recordsProcessed: number;
  outputMessage: string;
}

export type JobFn = (ctx: JobContext) => Promise<JobResult>;

export interface RegisteredJob {
  meta: JobMeta;
  execute: JobFn;
}
