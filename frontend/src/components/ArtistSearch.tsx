import { useEffect, useRef, useState } from 'react';
import { searchArtists } from '../api';
import type { ArtistResult } from '../types';

interface Props {
  value: string;
  onChange: (artist: string) => void;
}

export default function ArtistSearch({ value, onChange }: Props) {
  const [query, setQuery] = useState(value);
  const [results, setResults] = useState<ArtistResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const debounceRef = useRef<number | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      setOpen(false);
      setHighlighted(0);
      return;
    }
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchArtists(q);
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

  const select = (r: ArtistResult) => {
    onChange(r.artist);
    setQuery(r.artist);
    setOpen(false);
    setResults([]);
    setHighlighted(0);
  };

  const handleInput = (val: string) => {
    setQuery(val);
    if (val.trim() === '') {
      onChange('');
    } else if (value && val !== value) {
      onChange('');
    }
  };

  const clear = () => {
    setQuery('');
    onChange('');
    setOpen(false);
    setResults([]);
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
    <div ref={wrapperRef} className="artist-search">
      <div className="search-field">
        <input
          type="text"
          value={query}
          onChange={(e) => handleInput(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="هر خواننده‌ای (خالی بذاری میشه همه )"
          className="fa-input"
          autoComplete="off"
        />
        {loading && <span className="search-spinner" />}
        {query && !loading && (
          <button type="button" className="clear-btn" onClick={clear} aria-label="clear">
            ×
          </button>
        )}
      </div>

      {open && results.length > 0 && (
        <ul className="search-results artist-results">
          {results.map((r, i) => (
            <li key={r.artist}>
              <button
                type="button"
                className={`search-result-btn ${i === highlighted ? 'is-hl' : ''}`}
                onMouseEnter={() => setHighlighted(i)}
                onClick={() => select(r)}
              >
                <span className="sr-cover-wrap">
                  <img
                    src={`/api/game/cover/${r.song_id}`}
                    alt=""
                    className="sr-cover"
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                  <span className="sr-cover-fallback">
                    {r.artist.slice(0, 1).toUpperCase()}
                  </span>
                </span>
                <span className="sr-text">
                  <span className="sr-title">{r.artist}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}