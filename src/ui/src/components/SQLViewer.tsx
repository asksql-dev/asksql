import { useState, useCallback, useRef, useEffect } from "react";

interface Props {
  sql: string;
  retries?: number;
  explanation?: string | null;
}

export function SQLViewer({ sql, retries, explanation }: Props) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => { if (copyTimerRef.current) clearTimeout(copyTimerRef.current); };
  }, []);

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(sql);
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
  }, [sql]);

  const retryLabel = retries && retries > 0 ? ` (succeeded on retry ${retries})` : "";

  return (
    <div className="sqlviewer">
      <button
        className="sqlviewer__toggle"
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "\u25BE" : "\u25B8"} View SQL{retryLabel}
      </button>
      {open && (
        <div className="sqlviewer__content">
          {explanation && (
            <p className="sqlviewer__explanation">{explanation}</p>
          )}
          <div className="sqlviewer__code-wrapper">
            <button className="sqlviewer__copy" onClick={handleCopy}>
              {copied ? "Copied!" : "Copy"}
            </button>
            <pre className="sqlviewer__code">{sql}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
