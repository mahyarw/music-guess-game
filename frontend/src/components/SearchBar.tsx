import { useEffect, useRef, useState } from 'react';
import { searchSongs } from '../api';
import type { SearchResult } from '../types';

interface Props {
  onSelect: (song: SearchResult) => void;
  disabled?: boolean;
}

export default function SearchBar({ onSelect, disabled }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const debounceRef = useRef<number | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setOpen(false);
      setHighlighted(0);
      return;
    }
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchSongs(query.trim());
        setResults(res);
        setOpen(true);
        setHighlighted(0);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [query]);

  useEffect(() => {
    const handler = (e: MouseEvent | TouchEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, []);

  const select = (r: SearchResult) => {
    onSelect(r);
    setQuery('');
    setOpen(false);
    setResults([]);
    setHighlighted(0);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (!open || results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlighted((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlighted((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[highlighted]) select(results[highlighted]);
    }
  };

  return (
    <div ref={wrapperRef} className="search-wrapper">
      <div className="search-field">
        <svg
          className="search-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="نام آهنگ را بنویس"
          className="fa-input"
          disabled={disabled}
          autoComplete="off"
        />
        {loading && <span className="search-spinner" />}
      </div>

      {open && results.length > 0 && (
        <ul className="search-results">
          {results.map((r, i) => (
            <li key={r.id}>
              <button
                type="button"
                className={`search-result-btn ${i === highlighted ? 'is-hl' : ''}`}
                onMouseEnter={() => setHighlighted(i)}
                onClick={() => select(r)}
              >
                <span className="sr-cover-wrap">
                  <img
                    src={`/api/game/cover/${r.id}`}
                    alt=""
                    className="sr-cover"
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                  <span className="sr-cover-fallback">
                    {r.title.slice(0, 1).toUpperCase()}
                  </span>
                </span>
                <span className="sr-text">
                  <span className="sr-title">{r.title}</span>
                  <span className="sr-meta">
                    {r.artist}{r.year ? ` · ${r.year}` : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}