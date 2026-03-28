import { useCallback } from "react";
import type { AskSQLResponse } from "../types.ts";

interface Props {
  result: AskSQLResponse;
}

function exportCSV(rows: Record<string, unknown>[], columns: Array<{ name: string }>) {
  const visibleCols = columns.filter((c) => !c.name.startsWith("_target_"));
  const header = visibleCols.map((c) => `"${c.name}"`).join(",");
  const body = rows
    .map((row) =>
      visibleCols
        .map((c) => {
          const val = row[c.name];
          if (val === null || val === undefined) return "";
          if (typeof val === "string") return `"${val.replace(/"/g, '""')}"`;
          return String(val);
        })
        .join(","),
    )
    .join("\n");

  const csv = "\ufeff" + header + "\n" + body;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `asksql-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportJSON(rows: Record<string, unknown>[]) {
  const json = JSON.stringify(rows, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `asksql-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function MetaLine({ result }: Props) {
  const handleCSV = useCallback(() => exportCSV(result.rows, result.columns), [result]);
  const handleJSON = useCallback(() => exportJSON(result.rows), [result]);

  if (!result.success) {
    return (
      <div className="metaline metaline--error">
        <span>Query failed</span>
        <span className="metaline__time">{(result.totalTimeMs / 1000).toFixed(1)}s</span>
      </div>
    );
  }

  const countText = result.truncated
    ? `${result.rowCount.toLocaleString()}+ results (limited)`
    : result.rowCount === 1
      ? "1 result"
      : `${result.rowCount.toLocaleString()} results`;

  return (
    <div className="metaline">
      <div className="metaline__left">
        <span className="metaline__count">{countText}</span>
        <span className="metaline__sep">·</span>
        <span className="metaline__time">{(result.totalTimeMs / 1000).toFixed(1)}s</span>
        <span className="metaline__sep">·</span>
        <span className="metaline__cost">${result.tokenUsage.estimatedCost.toFixed(4)}</span>
      </div>
      {result.rows.length > 0 && (
        <div className="metaline__right">
          <button className="metaline__export" onClick={handleCSV} title="Export CSV">
            CSV
          </button>
          <button className="metaline__export" onClick={handleJSON} title="Export JSON">
            JSON
          </button>
        </div>
      )}
    </div>
  );
}
