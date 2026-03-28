/**
 * Job: Refresh Catalog
 * Runs every 24 hours — re-discovers metadata for all connectors.
 * Sampling is handled by a separate COLLECT_SAMPLES job.
 */

import type { JobMeta, JobFn } from "../types.js";
import { db } from "../../db/index.js";
import * as schema from "../../db/schema.js";
import { CatalogManager } from "../../catalog/catalog-manager.js";
import { createConnector } from "../../connector/registry.js";
import { getActiveConnectors } from "./instance-registry.js";

export const jobMeta: JobMeta = {
  code: "REFRESH_CATALOG",
  name: "Refresh Data Catalog",
  description: "Re-discovers metadata from all active connectors. Detects new/removed tables and columns.",
  groupCode: "DISCOVERY",
  defaultIntervalSeconds: 86400, // 24 hours
  defaultTimeoutSeconds: 600,    // 10 minutes
};

export const execute: JobFn = async (ctx) => {
  const connectors = await getActiveConnectors();
  let totalTables = 0;

  const catalogManager = new CatalogManager(db, schema);

  for (const row of connectors) {
    let connector;
    try {
      const config = JSON.parse(row.connection_config) as {
        connectionString: string;
        schemas?: string[];
        catalog?: string;
      };

      connector = createConnector(row.connector_type, config);
      await ctx.log("INFO", `Refreshing catalog for ${row.connector_code}...`);

      const summary = await catalogManager.refreshCatalog(
        row.connector_id,
        connector,
        {
          triggeredBy: "SCHEDULER",
          discoveryOptions: { schemas: config.schemas },
        },
      );

      totalTables += summary.tablesFound + summary.viewsFound;

      await ctx.log("INFO", `${row.connector_code}: ${summary.tablesFound} tables, ${summary.columnsFound} columns`);

      if (summary.tablesAdded > 0) {
        await ctx.log("INFO", `${row.connector_code}: ${summary.tablesAdded} new table(s) discovered`);
      }
      if (summary.tablesRemoved > 0) {
        await ctx.log("WARN", `${row.connector_code}: ${summary.tablesRemoved} table(s) removed`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await ctx.log("ERROR", `${row.connector_code}: ${msg}`);
    } finally {
      if (connector) await connector.disconnect().catch(() => {});
    }
  }

  return {
    recordsProcessed: totalTables,
    outputMessage: `Refreshed ${connectors.length} connector(s): ${totalTables} tables`,
  };
};
