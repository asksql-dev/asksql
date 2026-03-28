import { useState, useEffect, useCallback } from "react";
import { SearchBar } from "./components/SearchBar.tsx";
import { MetaLine } from "./components/MetaLine.tsx";
import { DataGrid } from "./components/DataGrid.tsx";
import { SQLViewer } from "./components/SQLViewer.tsx";
import { QueryHistory, loadHistory, saveToLocalHistory } from "./components/QueryHistory.tsx";
import { AdminPage } from "./components/AdminPage.tsx";
import type { AskSQLResponse, AuthInfo, ConnectorInfo, QueryHistoryItem } from "./types.ts";
import "./app.css";


export function App() {
  const [authInfo, setAuthInfo] = useState<AuthInfo | null>(null);
  const [showAdmin, setShowAdmin] = useState(() => window.location.hash === "#admin");
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [activeConnector, setActiveConnector] = useState<string>("");
  const [noConnectorsMessage, setNoConnectorsMessage] = useState("");
  const [result, setResult] = useState<AskSQLResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [connectorsLoaded, setConnectorsLoaded] = useState(false);
  const [loadingWord, setLoadingWord] = useState("Working...");

  const LOADING_WORDS = [
    "Working...", "Thinking...", "Analyzing...", "Reasoning...",
    "Debating...", "Discussing...", "Figuring out...", "Digging...",
    "Studying...", "Crunching...", "Considering...", "Evaluating...",
    "Weighing...", "Investigating...", "Researching...", "Deliberating...",
    "Brainstorming...", "Collaborating...", "Pondering...", "Processing...",
    "Brewing...", "Baking...", "Roasting...", "Contemplating...",
    "Reviewing...", "Cogitating...", "Entertaining...", "Revolving...",
    "Turning...", "Questioning...", "Ruminating...", "Mulling...",
    "Digesting...", "Chewing...", "Reminiscing...", "Eyeing...",
    "Exploring...", "Meditating...", "Wresting...", "Poring...",
    "Kicking...", "Concluding...", "Opining...", "Conceiving...",
    "Reflecting...", "Absorbing...", "Speculating...", "Obsessing...",
    "Assimilating...", "Drinking...", "Guessing...", "Believing...",
    "Rejecting...", "Enjoying...", "Simmering...", "Dreaming...",
    "Imagining...", "Hallucinating...", "Illusioning...", "Visualizing...",
    "Fabricating...", "Inventing...", "Fantasizing...", "Delusioning...",
    "Conceiting...", "Ignoring...", "Envisioning...", "Interpreting...",
    "Translating...", "Pretending...", "Misjudging...", "Reporting...",
    "Delegating...", "Representing...", "Presenting...", "Drawing...",
    "Painting...", "Frying...", "Steaming...",
  ];

  useEffect(() => {
    if (!isLoading) return;
    setLoadingWord(LOADING_WORDS[Math.floor(Math.random() * LOADING_WORDS.length)]);
    const timer = setInterval(() => {
      setLoadingWord(LOADING_WORDS[Math.floor(Math.random() * LOADING_WORDS.length)]);
    }, 3000);
    return () => clearInterval(timer);
  }, [isLoading]);
  const [history, setHistory] = useState<QueryHistoryItem[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showUserInfo, setShowUserInfo] = useState(false);

  // Close dropdowns on Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowHistory(false);
        setShowUserInfo(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  // Load history when connector changes
  useEffect(() => {
    if (activeConnector) {
      loadHistory(activeConnector).then(({ items }) => setHistory(items));
    }
  }, [activeConnector]);

  // Load auth info on mount
  // Load auth info on mount and refresh on window focus
  const fetchAuth = useCallback(() => {
    fetch("/api/auth/me")
      .then((r) => r.ok ? r.json() : null)
      .then((data) => { if (data) setAuthInfo(data); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchAuth();
    const onFocus = () => fetchAuth();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchAuth]);

  // Load connectors on mount
  useEffect(() => {
    fetch("/api/connectors")
      .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then((data) => {
        if (data.connectors && data.connectors.length > 0) {
          setConnectors(data.connectors);
          setActiveConnector(data.connectors[0].code);
        } else {
          setNoConnectorsMessage(
            data.message || "No Data Store connectors defined. Please define at least 1 connector."
          );
        }
        setConnectorsLoaded(true);
      })
      .catch(() => {
        setNoConnectorsMessage("Failed to connect to AskSQL server.");
        setConnectorsLoaded(true);
      });
  }, []);

  const handleAsk = useCallback(async (question: string) => {
    if (!activeConnector) return;
    setCurrentQuestion(question);
    setIsLoading(true);
    setResult(null);

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, connector: activeConnector, maxRows: 5000 }),
      });
      if (!res.ok) throw new Error(`Server error (${res.status})`);
      const data: AskSQLResponse = await res.json();
      setResult(data);

      // Save to history
      const historyItem: QueryHistoryItem = {
        id: String(Date.now()),
        question,
        success: data.success,
        rowCount: data.rowCount,
        totalTimeMs: data.totalTimeMs,
        connector: activeConnector,
        createdAt: new Date().toISOString(),
      };
      saveToLocalHistory(historyItem);
      loadHistory(activeConnector).then(({ items }) => setHistory(items));

      if (data.success) {
        document.title = `(${data.rowCount}) AskSQL`;
      } else {
        document.title = "AskSQL";
      }
    } catch (err: unknown) {
      setResult({
        success: false,
        question,
        sql: null,
        explanation: null,
        rows: [],
        columns: [],
        rowCount: 0,
        truncated: false,
        executionTimeMs: 0,
        totalTimeMs: 0,
        retries: 0,
        tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCost: 0 },
        error: (err instanceof Error ? err.message : "Network error"),
      });
    } finally {
      setIsLoading(false);
    }
  }, [activeConnector]);

  const hasResult = result !== null;
  const isEmpty = !hasResult && !isLoading;

  // Admin page
  if (showAdmin) {
    return <AdminPage onBack={() => { setShowAdmin(false); window.location.hash = ""; }} />;
  }

  // No connectors defined
  if (connectorsLoaded && noConnectorsMessage) {
    return (
      <div className="app app--empty">
        <div className="header header--centered">
          <div className="brand">
            <h1 className="brand__title">AskSQL</h1>
            <p className="brand__subtitle">Ask your data in plain English</p>
          </div>
          <div className="no-connectors">
            <p className="no-connectors__message">{noConnectorsMessage}</p>
            <p className="no-connectors__help">
              1. Define your connectors in <code>.env.connectors</code><br />
              2. Restart the server
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`app ${isEmpty ? "app--empty" : "app--results"}`}>
      {/* Top-right navigation */}
      <div className="top-nav">
        <button className="nav-pill" onClick={() => { setResult(null); setCurrentQuestion(""); }} title="Back to home" aria-label="Back to home">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            <polyline points="9 22 9 12 15 12 15 22" />
          </svg>
        </button>
        {(authInfo?.isAdmin !== false) && <button className="nav-pill" onClick={() => { setShowAdmin(true); window.location.hash = "admin"; }} title="Admin dashboard" aria-label="Admin dashboard">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
          Admin
        </button>}
        <div className="history-toggle">
          <button
            className="nav-pill"
            onClick={() => setShowHistory(!showHistory)}
            title="Search history"
            aria-label="Search history"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            Search History
          </button>
          {showHistory && (
            <div className="history-dropdown">
              <button className="history-dropdown__close" onClick={() => setShowHistory(false)} title="Close" aria-label="Close history dropdown">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
              <QueryHistory items={history} onSelect={(q) => { setShowHistory(false); handleAsk(q); }} />
            </div>
          )}
        </div>
        {authInfo?.authMode === "proxy" && (
          <div className="user-toggle">
            <button
              className="nav-pill"
              onClick={() => setShowUserInfo(!showUserInfo)}
              title="User info"
              aria-label="User info"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              {authInfo.userName ?? authInfo.userId ?? ""}
            </button>
            {showUserInfo && (
              <div className="user-dropdown">
                <button className="user-dropdown__close" onClick={() => setShowUserInfo(false)} title="Close" aria-label="Close user info dropdown">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
                <div className="user-dropdown__content">
                  <div className="user-dropdown__row"><span className="user-dropdown__label">User</span><span>{authInfo.userId ?? "—"}</span></div>
                  <div className="user-dropdown__row"><span className="user-dropdown__label">Name</span><span>{authInfo.userName ?? "—"}</span></div>
                  <div className="user-dropdown__row"><span className="user-dropdown__label">Role</span><span>{authInfo.isAdmin ? "Admin" : "User"}</span></div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className={`header ${isEmpty ? "header--centered" : "header--top"}`}>
        {isEmpty && (
          <div className="brand">
            <h1 className="brand__title">AskSQL</h1>
          </div>
        )}

        {connectors.length > 1 && connectors.length <= 4 && (
          <div className="connector-selector">
            {connectors.map((conn) => (
              <button
                key={conn.code}
                className={`connector-selector__item ${conn.code === activeConnector ? "connector-selector__item--active" : ""}`}
                onClick={() => { setActiveConnector(conn.code); setResult(null); }}
                title={conn.description}
              >
                {conn.name}
              </button>
            ))}
          </div>
        )}

        {connectors.length >= 5 && (
          <div className="connector-selector">
            <select
              className="connector-selector__dropdown"
              value={activeConnector}
              onChange={(e) => { setActiveConnector(e.target.value); setResult(null); }}
            >
              {connectors.map((conn) => (
                <option key={conn.code} value={conn.code}>
                  {conn.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <SearchBar
          onSubmit={handleAsk}
          isLoading={isLoading}
          placeholder="Ask your data in plain English..."
          externalValue={currentQuestion}
        />

        {isEmpty && activeConnector && (
          <>
            <p className="ask-hint">
              Ask any questions about your{" "}
              <strong>{connectors.find((c) => c.code === activeConnector)?.name ?? "data store"}</strong>
            </p>
            <QueryHistory items={history} onSelect={handleAsk} />
          </>
        )}
      </div>

      {isLoading && (
        <div className="loading">
          <div className="loading__bar" />
          <span className="loading__text">{loadingWord}</span>
        </div>
      )}

      {result && (
        <div className="results">
          <MetaLine result={result} />

          {result.success && result.rows.length > 0 && (
            <DataGrid
              rows={result.rows}
              columns={result.columns}
            />
          )}

          {result.success && result.rows.length === 0 && (
            <div className="empty-results">
              <p>No results found for "{currentQuestion}"</p>
              <p className="empty-results__tip">
                Try simpler language or ask "what tables do you have?" to explore.
              </p>
            </div>
          )}

          {!result.success && (
            <div className="error-results">
              <p className="error-results__message">{result.error}</p>
              <p className="error-results__tip">
                Try rephrasing your question or break it into simpler parts.
              </p>
            </div>
          )}

          {result.sql && <SQLViewer sql={result.sql} retries={result.retries} explanation={result.explanation} />}
        </div>
      )}

    </div>
  );
}
