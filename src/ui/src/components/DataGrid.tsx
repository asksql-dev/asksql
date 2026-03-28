import { useState, useMemo, useEffect } from "react";

interface Props {
  rows: Record<string, unknown>[];
  columns: Array<{ name: string; type: string }>;
  pageSize?: number;
}

function formatHeader(name: string): string {
  if (name.startsWith("_target_")) return "";
  return name
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatCell(value: unknown, columnName: string): string {
  if (value === null || value === undefined) return "\u2014";

  if (typeof value === "number" || typeof value === "bigint") {
    const num = Number(value);
    if (/amount|revenue|cost|price|salary|budget|total/i.test(columnName)) {
      return num.toLocaleString("en-US", { style: "currency", currency: "USD" });
    }
    if (/percent|rate|pct/i.test(columnName)) {
      return num.toFixed(2) + "%";
    }
    return num.toLocaleString();
  }

  if (value instanceof Date || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value))) {
    try {
      return new Date(value as string).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return String(value);
    }
  }

  if (value === true || value === "Y") return "\u2713";
  if (value === false || value === "N") return "\u2717";

  const str = String(value);
  return str.length > 100 ? str.substring(0, 100) + "\u2026" : str;
}

export function DataGrid({ rows, columns, pageSize = 20 }: Props) {
  const [page, setPage] = useState(0);
  const [sortCol, setSortCol] = useState<string | null>(null);

  // Reset page when data changes (new query)
  useEffect(() => { setPage(0); }, [rows]);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  // Filter out internal columns
  const visibleColumns = useMemo(
    () => columns.filter((c) => !c.name.startsWith("_target_")),
    [columns],
  );

  // Sort rows
  const sortedRows = useMemo(() => {
    if (!sortCol) return rows;
    return [...rows].sort((a, b) => {
      const av = a[sortCol];
      const bv = b[sortCol];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      // Numeric comparison if both values are numbers or numeric strings
      const an = Number(av);
      const bn = Number(bv);
      if (!isNaN(an) && !isNaN(bn)) {
        const cmp = an - bn;
        return sortDir === "asc" ? cmp : -cmp;
      }
      const cmp = String(av).localeCompare(String(bv));
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [rows, sortCol, sortDir]);

  // Paginate
  const totalPages = Math.ceil(sortedRows.length / pageSize);
  const pageRows = sortedRows.slice(page * pageSize, (page + 1) * pageSize);
  const start = page * pageSize + 1;
  const end = Math.min((page + 1) * pageSize, sortedRows.length);

  const handleSort = (colName: string) => {
    if (sortCol === colName) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(colName);
      setSortDir("asc");
    }
    setPage(0);
  };

  return (
    <div className="datagrid">
      <div className="datagrid__scroll">
        <table className="datagrid__table">
          <thead>
            <tr>
              {visibleColumns.map((col) => (
                <th
                  key={col.name}
                  className="datagrid__th"
                  onClick={() => handleSort(col.name)}
                >
                  {formatHeader(col.name)}
                  {sortCol === col.name && (
                    <span className="datagrid__sort">
                      {sortDir === "asc" ? " \u25B2" : " \u25BC"}
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row, i) => {
              const rowKey = `row-${page * pageSize + i}`;
              return (
              <tr key={rowKey} className={i % 2 === 0 ? "datagrid__tr" : "datagrid__tr datagrid__tr--alt"}>
                {visibleColumns.map((col) => (
                  <td
                    key={col.name}
                    className="datagrid__td"
                    title={row[col.name] != null ? String(row[col.name]) : ""}
                  >
                    {formatCell(row[col.name], col.name)}
                  </td>
                ))}
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="datagrid__pagination">
          <button
            className="datagrid__page-btn"
            disabled={page === 0}
            onClick={() => setPage(0)}
          >
            &laquo;
          </button>
          <button
            className="datagrid__page-btn"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span className="datagrid__page-info">
            {start}-{end} of {sortedRows.length.toLocaleString()}
          </span>
          <button
            className="datagrid__page-btn"
            disabled={page >= totalPages - 1}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
          <button
            className="datagrid__page-btn"
            disabled={page >= totalPages - 1}
            onClick={() => setPage(totalPages - 1)}
          >
            &raquo;
          </button>
        </div>
      )}
    </div>
  );
}
