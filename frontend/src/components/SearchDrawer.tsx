import { useEffect } from 'react';
import SearchBar from './SearchBar';
import type { SearchResult } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  onSelect: (r: SearchResult) => void;
  disabled?: boolean;
}

export default function SearchDrawer({ open, onClose, onSelect, disabled }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="drawer-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-handle" />
        <div className="drawer-body">
          <SearchBar
            onSelect={(r) => { onSelect(r); onClose(); }}
            disabled={disabled}
          />
        </div>
      </div>
    </div>
  );
}