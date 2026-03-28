import React, { useState, useEffect, useRef } from "react";

interface AdminData {
  connectors: Array<{
    code: string;
    name: string;
    type: string;
    initialized: boolean;
    lastRefresh: {
      status: string;
      startedAt: string;
      durationMs: number;
      tables: number;
      columns: number;
    } | null;
  }>;
  jobs: Array<{
    code: string;
    name: string;
    enabled: string;
    interval_seconds: number;
    timeout_seconds: number;
    next_run_at: string | null;
    last_status: string | null;
    last_run_at: string | null;
    last_duration_ms: number | null;
    last_records: number | null;
    last_output: string | null;
  }>;
  eventQueue: Array<{ status: string; count: string }>;
  queryStats: {
    total_queries?: string;
    successful?: string;
    failed?: string;
    avg_time_ms?: string;
    total_cost?: string;
  };
}

interface TokenUsageRow {
  usage_date: string;
  connector_code: string | null;
  query_count: number;
  prompt_tokens: number;
  completion_tokens: number;
  estimated_cost_cents: number;
}

interface EventQueueRow {
  event_queue_id: string;
  event_type_code: string;
  event_status: string;
  event_payload: string | null;
  received_at: string;
  processing_started_at: string | null;
  processed_at: string | null;
  retry_count: number;
  error_message: string | null;
  processing_message: string | null;
}

function formatInterval(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

function formatTime(iso: string | null): string {
  if (!iso) return "--";
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatDate(iso: string | null): string {
  if (!iso) return "--";
  const d = new Date(iso);
  return d.toLocaleDateString([], { month: "short", day: "numeric" }) + " " + formatTime(iso);
}

export function AdminPage({ onBack }: { onBack: () => void }) {
  const [data, setData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runningJob, setRunningJob] = useState<string | null>(null);
  const [tokenUsage, setTokenUsage] = useState<{ rows: TokenUsageRow[]; total: number }>({ rows: [], total: 0 });
  const [tokenPage, setTokenPage] = useState(0);
  const TOKEN_PAGE_SIZE = 10;
  const [events, setEvents] = useState<{ rows: EventQueueRow[]; total: number }>({ rows: [], total: 0 });
  const [eventPage, setEventPage] = useState(0);
  const [expandedEvent, setExpandedEvent] = useState<string | null>(null);
  const EVENT_PAGE_SIZE = 10;
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clean up polling on unmount
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const loadData = () => {
    setLoading(true);
    setError(null);
    fetch("/api/admin/overview")
      .then((r) => {
        if (r.status === 403) throw new Error("ACCESS_DENIED");
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d) => { setData(d); setLoading(false); })
      .catch((e) => {
        if (e.message === "ACCESS_DENIED") {
          setError("Access denied. You do not have admin privileges.");
        } else {
          setError(`Failed to load admin data: ${e.message}`);
        }
        setLoading(false);
      });
  };

  const loadEvents = (page: number) => {
    fetch(`/api/admin/events?page=${page}&pageSize=${EVENT_PAGE_SIZE}`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => { setEvents(d); setEventPage(page); })
      .catch((e) => { setError(`Failed to load events: ${e.message}`); });
  };

  const loadTokenUsage = (page: number) => {
    fetch(`/api/admin/token-usage?page=${page}&pageSize=${TOKEN_PAGE_SIZE}`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => { setTokenUsage(d); setTokenPage(page); })
      .catch((e) => { setError(`Failed to load token usage: ${e.message}`); });
  };

  useEffect(() => { loadData(); loadTokenUsage(0); loadEvents(0); }, []);

  const exportTokenUsageCsv = () => {
    if (tokenUsage.rows.length === 0) return;
    const headers = ["Date", "Connector", "Queries", "Prompt Tokens", "Completion Tokens", "Cost ($)"];
    const csvRows = tokenUsage.rows.map((r: TokenUsageRow) =>
      [r.usage_date, r.connector_code ?? "unknown", r.query_count, r.prompt_tokens, r.completion_tokens, (r.estimated_cost_cents / 100).toFixed(4)].join(",")
    );
    const csv = [headers.join(","), ...csvRows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `asksql-token-usage.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleJob = async (code: string) => {
    try {
      const res = await fetch(`/api/admin/jobs/${code}/toggle`, { method: "POST" });
      if (!res.ok) console.error(`Toggle failed: HTTP ${res.status}`);
    } catch (err) {
      console.error("Toggle failed:", err);
    }
    loadData();
  };

  const triggerJob = async (code: string) => {
    const currentJob = data?.jobs.find((j: AdminData["jobs"][0]) => j.code === code);
    const prevRunAt = currentJob?.last_run_at;

    setRunningJob(code);
    try {
      const res = await fetch(`/api/admin/jobs/${code}/run`, { method: "POST" });
      if (!res.ok) { setRunningJob(null); return; }
    } catch { setRunningJob(null); return; }

    // Wait 3s for scheduler to pick up the job, then poll until done
    await new Promise((r) => setTimeout(r, 3000));

    // Clear any previous poll
    if (pollRef.current) clearInterval(pollRef.current);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch("/api/admin/overview");
        if (!res.ok) return;
        const d = await res.json() as AdminData;
        const job = d.jobs.find((j: AdminData["jobs"][0]) => j.code === code);
        if (!job) return;

        // Done when: last_run_at changed AND status is not RUNNING
        if (job.last_run_at !== prevRunAt && job.last_status !== "RUNNING") {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          setRunningJob(null);
          setData(d);
        }
      } catch { /* keep polling */ }
    }, 2000);

    // Safety: stop polling after 120s
    timeoutRef.current = setTimeout(() => {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
      setRunningJob(null);
      loadData();
    }, 120000);
  };

  if (loading && !data) {
    return <div className="admin"><p className="admin__loading">Loading...</p></div>;
  }

  if (!data) {
    return <div className="admin"><p>Failed to load admin data.</p></div>;
  }

  const totalEvents = data.eventQueue.reduce((s, e) => s + Number(e.count), 0);

  return (
    <div className="admin">
      <div className="admin__header">
        <button className="admin__back" onClick={onBack} title="Back to search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            <polyline points="9 22 9 12 15 12 15 22" />
          </svg>
          AskSQL
        </button>
        <h1 className="admin__title">Admin</h1>
        <button className="admin__refresh" onClick={loadData}>Refresh</button>
      </div>

      {error && <div className="admin__error">{error}</div>}

      {/* Connectors */}
      <section className="admin__section">
        <h2 className="admin__section-title">Connectors</h2>
        <table className="admin__table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Type</th>
              <th>Status</th>
              <th>Last Refresh</th>
              <th>Tables</th>
              <th>Columns</th>
            </tr>
          </thead>
          <tbody>
            {data.connectors.map((c) => (
              <tr key={c.code}>
                <td>{c.code}</td>
                <td>{c.name}</td>
                <td>{c.type}</td>
                <td>{c.initialized ? "Connected" : "Disconnected"}</td>
                <td>{c.lastRefresh ? `${c.lastRefresh.status} (${formatDate(c.lastRefresh.startedAt)})` : "--"}</td>
                <td>{c.lastRefresh?.tables ?? "--"}</td>
                <td>{c.lastRefresh?.columns ?? "--"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Query Stats */}
      <section className="admin__section">
        <h2 className="admin__section-title">Query Stats</h2>
        <div className="admin__stats-row">
          <div className="admin__stat">
            <span className="admin__stat-value">{data.queryStats.total_queries ?? 0}</span>
            <span className="admin__stat-label">Total Queries</span>
          </div>
          <div className="admin__stat">
            <span className="admin__stat-value">{data.queryStats.successful ?? 0}</span>
            <span className="admin__stat-label">Successful</span>
          </div>
          <div className="admin__stat">
            <span className="admin__stat-value">{data.queryStats.failed ?? 0}</span>
            <span className="admin__stat-label">Failed</span>
          </div>
          <div className="admin__stat">
            <span className="admin__stat-value">{data.queryStats.avg_time_ms ? `${(Number(data.queryStats.avg_time_ms) / 1000).toFixed(1)}s` : "--"}</span>
            <span className="admin__stat-label">Avg Time</span>
          </div>
          <div className="admin__stat">
            <span className="admin__stat-value">${data.queryStats.total_cost ?? "0"}</span>
            <span className="admin__stat-label">Total Cost</span>
          </div>
        </div>
      </section>

      {/* Daily Token Usage */}
      <section className="admin__section">
        <div className="admin__section-header">
          <h2 className="admin__section-title">Daily Token Usage by Connector</h2>
          {tokenUsage.rows.length > 0 && (
            <button className="admin__export-btn" onClick={exportTokenUsageCsv}>CSV</button>
          )}
        </div>
        {tokenUsage.rows.length === 0 ? (
          <p className="admin__empty">No usage data yet. Data aggregates daily.</p>
        ) : (
          <>
            <table className="admin__table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Connector</th>
                  <th>Queries</th>
                  <th>Prompt Tokens</th>
                  <th>Completion Tokens</th>
                  <th>Cost ($)</th>
                </tr>
              </thead>
              <tbody>
                {tokenUsage.rows.map((r: any, i: number) => (
                  <tr key={`${r.usage_date}-${r.connector_code}`}>
                    <td>{r.usage_date}</td>
                    <td>{r.connector_code ?? "unknown"}</td>
                    <td>{r.query_count}</td>
                    <td>{Number(r.prompt_tokens).toLocaleString()}</td>
                    <td>{Number(r.completion_tokens).toLocaleString()}</td>
                    <td>${(r.estimated_cost_cents / 100).toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="admin__pagination">
              <button disabled={tokenPage === 0} onClick={() => loadTokenUsage(tokenPage - 1)}>Prev</button>
              <span>Page {tokenPage + 1} of {Math.max(1, Math.ceil(tokenUsage.total / TOKEN_PAGE_SIZE))}</span>
              <button disabled={(tokenPage + 1) * TOKEN_PAGE_SIZE >= tokenUsage.total} onClick={() => loadTokenUsage(tokenPage + 1)}>Next</button>
            </div>
          </>
        )}
      </section>

      {/* Scheduler Jobs */}
      <section className="admin__section">
        <h2 className="admin__section-title">Scheduler Jobs</h2>
        <table className="admin__table">
          <thead>
            <tr>
              <th>Job</th>
              <th>Enabled</th>
              <th>Interval</th>
              <th>Next Run</th>
              <th>Last Run</th>
              <th>Last Status</th>
              <th>Duration</th>
              <th>Output</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.jobs.map((j: AdminData["jobs"][0]) => (
              <tr key={j.code}>
                <td>{j.name}</td>
                <td>{j.enabled === "Y" ? "On" : "Off"}</td>
                <td>{formatInterval(j.interval_seconds)}</td>
                <td>{formatDate(j.next_run_at)}</td>
                <td>{formatDate(j.last_run_at)}</td>
                <td>{j.last_status ?? "--"}</td>
                <td>{j.last_duration_ms != null ? `${(j.last_duration_ms / 1000).toFixed(1)}s` : "--"}</td>
                <td className="admin__output" title={j.last_output ?? ""}>{j.last_output ?? "--"}</td>
                <td className="admin__actions">
                  <button onClick={() => toggleJob(j.code)}>{j.enabled === "Y" ? "Disable" : "Enable"}</button>
                  <button onClick={() => triggerJob(j.code)} disabled={runningJob === j.code}>
                    {runningJob === j.code ? "Running..." : "Run Now"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Event Queue Summary */}
      <section className="admin__section">
        <div className="admin__section-header">
          <h2 className="admin__section-title">Event Queue</h2>
          <button className="admin__refresh" onClick={() => { loadData(); loadEvents(eventPage); }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </svg>
            Refresh
          </button>
        </div>
        <div className="admin__stats-row">
          {data.eventQueue.map((e) => (
            <div key={e.status} className="admin__stat">
              <span className="admin__stat-value">{e.count}</span>
              <span className="admin__stat-label">{e.status}</span>
            </div>
          ))}
          <div className="admin__stat">
            <span className="admin__stat-value">{totalEvents}</span>
            <span className="admin__stat-label">TOTAL</span>
          </div>
        </div>

        {/* Event Queue Detail */}
        {events.rows.length > 0 && (
          <>
            <h3 className="admin__subtitle">Recent Events</h3>
            <table className="admin__table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Type</th>
                  <th>Received</th>
                  <th>Processed</th>
                  <th>Duration</th>
                  <th>Retries</th>
                  <th>Status</th>
                  <th>Message</th>
                </tr>
              </thead>
              <tbody>
                {events.rows.map((e: EventQueueRow) => {
                  const id = String(e.event_queue_id);
                  const isExpanded = expandedEvent === id;
                  return (
                    <React.Fragment key={id}>
                      <tr
                        style={{ cursor: "pointer" }}
                        title="Click on the row to see event payload"
                        onClick={() => setExpandedEvent(isExpanded ? null : id)}
                      >
                        <td>{isExpanded ? "\u25BE" : "\u25B8"} {id}</td>
                        <td>{e.event_type_code}</td>
                        <td>{formatDate(e.received_at)}</td>
                        <td>{e.processed_at ? formatDate(e.processed_at) : "--"}</td>
                        <td>{e.processed_at && e.processing_started_at ? `${new Date(e.processed_at).getTime() - new Date(e.processing_started_at).getTime()}ms` : "--"}</td>
                        <td>{e.retry_count > 0 ? e.retry_count : "--"}</td>
                        <td>{e.event_status}</td>
                        <td className="admin__output" title={e.processing_message || e.error_message || ""}>{e.processing_message || e.error_message || "--"}</td>
                      </tr>
                      {isExpanded && (
                        <tr>
                          <td colSpan={8}>
                            <pre className="admin__payload">{
                              (() => { try { return JSON.stringify(JSON.parse(e.event_payload), null, 2); } catch { return e.event_payload; } })()
                            }</pre>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
            <div className="admin__pagination">
              <button disabled={eventPage === 0} onClick={() => loadEvents(eventPage - 1)}>Prev</button>
              <span>Page {eventPage + 1} of {Math.max(1, Math.ceil(events.total / EVENT_PAGE_SIZE))}</span>
              <button disabled={(eventPage + 1) * EVENT_PAGE_SIZE >= events.total} onClick={() => loadEvents(eventPage + 1)}>Next</button>
            </div>
          </>
        )}
      </section>

    </div>
  );
}
