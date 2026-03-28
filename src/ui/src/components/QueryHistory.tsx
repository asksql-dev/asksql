import type { QueryHistoryItem } from "../types.ts";

const STORAGE_KEY = "asksql_history";
const MAX_LOCAL_ITEMS = 20;

/** Save a query to localStorage */
export function saveToLocalHistory(item: QueryHistoryItem) {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as QueryHistoryItem[];
    stored.unshift(item);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored.slice(0, MAX_LOCAL_ITEMS)));
  } catch { /* localStorage may be unavailable */ }
}

/** Load history — tries server first (authenticated), falls back to localStorage */
export async function loadHistory(connector?: string): Promise<{ items: QueryHistoryItem[]; source: "server" | "local" }> {
  try {
    const params = new URLSearchParams({ limit: "20" });
    if (connector) params.set("connector", connector);
    const res = await fetch(`/api/history?${params}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.authenticated && data.history?.length > 0) {
      return { items: data.history, source: "server" };
    }
  } catch { /* server unavailable */ }

  // Fallback to localStorage — filter by connector
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as QueryHistoryItem[];
    const filtered = connector ? stored.filter((i) => i.connector === connector) : stored;
    return { items: filtered, source: "local" };
  } catch {
    return { items: [], source: "local" };
  }
}

interface QueryHistoryProps {
  items: QueryHistoryItem[];
  onSelect: (question: string) => void;
}

export function QueryHistory({ items, onSelect }: QueryHistoryProps) {
  if (items.length === 0) return null;

  return (
    <div className="query-history">
      <h3 className="query-history__title">Recent Queries</h3>
      <ul className="query-history__list">
        {items.map((item) => (
          <li key={item.id} className="query-history__item">
            <button
              className="query-history__question"
              onClick={() => onSelect(item.question)}
            >
              {item.question}
            </button>
            <span className="query-history__meta">
              {item.success ? `${item.rowCount ?? 0} rows` : "failed"}
              {item.totalTimeMs ? ` · ${(item.totalTimeMs / 1000).toFixed(1)}s` : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
