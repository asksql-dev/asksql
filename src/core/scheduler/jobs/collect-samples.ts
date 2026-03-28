/**
 * Job: Collect Samples
 *
 * Runs every 24 hours — collects sample values for low-cardinality columns
 * across all connectors. Fires immediately on first startup, then daily.
 *
 * Sampling is separate from catalog refresh:
 * - Catalog refresh: discover + persist metadata (fast)
 * - Sample collection: query distinct values from each connector (slow, background)
 *
 * The LLM context refresh (every 10 min) reads whatever samples exist in DB.
 * New instances start with no samples — context works at ~80% accuracy.
 * After first sample run completes, accuracy jumps to ~90%+.
 */

import type { JobMeta, JobFn } from "../types.js";
import { db } from "../../db/index.js";
import * as schema from "../../db/schema.js";
import { CatalogManager } from "../../catalog/catalog-manager.js";
import { createConnector } from "../../connector/registry.js";
import { getActiveConnectors } from "./instance-registry.js";

export const jobMeta: JobMeta = {
  code: "COLLECT_SAMPLES",
  name: "Collect Column Samples",
  description: "Collects sample values for low-cardinality columns from all active connectors. Runs daily.",
  groupCode: "DISCOVERY",
  defaultIntervalSeconds: 86400, // 24 hours
  defaultTimeoutSeconds: 600,    // 10 minutes
};

export const execute: JobFn = async (ctx) => {
  const connectors = await getActiveConnectors();
  let totalSamples = 0;
  let totalWithValues = 0;

  const catalogManager = new CatalogManager(db, schema);

  for (const row of connectors) {
    let connector;
    try {
      const config = JSON.parse(row.connection_config) as {
        connectionString: string;
        schemas?: string[];
        catalog?: string;
      };

      connector = createConnector(row.connector_type, { ...config });

      // Identify sample candidates from persisted catalog
      const sampleRequests = await catalogManager.identifySampleCandidates(row.connector_id);
      if (sampleRequests.length === 0) {
        await ctx.log("INFO", `${row.connector_code}: no sample candidates`);
        continue;
      }

      await ctx.log("INFO", `${row.connector_code}: sampling ${sampleRequests.length} tables...`);

      const sampleResults = await connector.collectSamples(sampleRequests);
      const samples = sampleResults.reduce((sum, r) => sum + r.samples.length, 0);
      const withValues = sampleResults.reduce(
        (sum, r) => sum + r.samples.filter(s => s.sampleValues.length > 0).length, 0,
      );

      await catalogManager.persistSamples(sampleResults);

      totalSamples += samples;
      totalWithValues += withValues;

      await ctx.log("INFO", `${row.connector_code}: ${samples} samples, ${withValues} with values`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await ctx.log("ERROR", `${row.connector_code}: ${msg}`);
    } finally {
      if (connector) await connector.disconnect().catch(() => {});
    }
  }

  return {
    recordsProcessed: totalSamples,
    outputMessage: `Sampled ${connectors.length} connector(s): ${totalSamples} columns, ${totalWithValues} with values`,
  };
};
