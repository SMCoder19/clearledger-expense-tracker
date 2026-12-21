import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { getCurrencyInfo, searchCurrencies } from '../../lib/currencies';

export interface CurrencySelectProps {
  label?: string;
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  error?: string;
  hint?: string;
}

export function CurrencySelect({
  label,
  value,
  onChange,
  disabled,
  error,
  hint,
}: CurrencySelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const current = getCurrencyInfo(value);
  const filtered = searchCurrencies(query);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 20);
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative w-full space-y-1.5">
      {label && <label className="block text-xs font-medium text-text-secondary">{label}</label>}
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setQuery('');
          setOpen((v) => !v);
        }}
        className={`flex h-10 w-full items-center justify-between gap-2 rounded-xl border bg-surface-elevated px-3 text-left text-sm text-text-primary transition-colors ${
          error
            ? 'border-danger'
            : 'border-border hover:border-border-strong focus:border-accent'
        } disabled:opacity-50 disabled:cursor-not-allowed`}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 truncate">
          <span className="inline-flex min-w-[2.25rem] items-center justify-center rounded-md bg-surface px-1.5 py-0.5 text-xs font-semibold text-accent">
            {current.symbol}
          </span>
          <span className="font-medium">{current.code}</span>
          <span className="truncate text-text-secondary">— {current.name}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-text-muted transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 overflow-hidden rounded-2xl border border-border-strong bg-surface shadow-modal animate-fade-in">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Search className="h-4 w-4 text-text-muted shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search code, name, or symbol..."
              className="w-full bg-transparent text-sm text-text-primary placeholder:text-text-muted focus:outline-none"
            />
          </div>
          <ul role="listbox" className="max-h-60 overflow-y-auto p-1.5">
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-text-muted">No matching currencies</li>
            ) : (
              filtered.map((c) => {
                const selected = c.code === value.toUpperCase();
                return (
                  <li key={c.code}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onChange(c.code);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition-colors ${
                        selected
                          ? 'bg-accent/15 text-text-primary'
                          : 'text-text-secondary hover:bg-surface-elevated hover:text-text-primary'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <span className="inline-flex min-w-[2.25rem] items-center justify-center rounded-md bg-surface-elevated px-1.5 py-0.5 text-xs font-semibold text-text-primary">
                          {c.symbol}
                        </span>
                        <span className="font-medium text-text-primary">{c.code}</span>
                        <span className="truncate text-xs text-text-secondary">{c.name}</span>
                      </span>
                      {selected && <Check className="h-4 w-4 shrink-0 text-accent" />}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
      {!error && hint && <p className="text-xs text-text-muted">{hint}</p>}
    </div>
  );
}
