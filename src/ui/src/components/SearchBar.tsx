import { useState, useRef, useCallback, useEffect, type KeyboardEvent } from "react";

interface Props {
  onSubmit: (question: string) => void;
  isLoading: boolean;
  placeholder?: string;
  externalValue?: string;
}

export function SearchBar({ onSubmit, isLoading, placeholder, externalValue }: Props) {
  const [value, setValue] = useState("");

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Sync with external value (e.g., from history selection)
  useEffect(() => {
    if (externalValue != null) {
      setValue(externalValue);
      // Auto-resize after value is set
      requestAnimationFrame(() => {
        const ta = textareaRef.current;
        if (!ta) return;
        ta.style.height = "auto";
        ta.style.height = Math.min(ta.scrollHeight, 120) + "px";
      });
    }
  }, [externalValue]);

  const handleSubmit = useCallback(() => {
    const trimmed = value.trim();
    if (trimmed.length < 3 || isLoading) return;
    onSubmit(trimmed);
  }, [value, isLoading, onSubmit]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
      if (e.key === "Escape") {
        setValue("");
        textareaRef.current?.blur();
      }
    },
    [handleSubmit],
  );

  // Auto-resize textarea
  const handleInput = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 120) + "px";
  }, []);

  return (
    <div className="searchbar">
      <textarea
        ref={textareaRef}
        className="searchbar__input"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          handleInput();
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder ?? "Ask your data in plain English..."}
        rows={1}
        disabled={isLoading}
        autoFocus
      />
      {value.length > 0 && !isLoading && (
        <button
          className="searchbar__clear"
          onClick={() => { setValue(""); textareaRef.current?.focus(); }}
          aria-label="Clear"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      )}
      <button
        className="searchbar__btn"
        onClick={handleSubmit}
        disabled={isLoading || value.trim().length < 3}
        aria-label="Search"
      >
        {isLoading ? (
          <span className="searchbar__spinner" />
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        )}
      </button>
    </div>
  );
}
