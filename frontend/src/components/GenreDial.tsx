import { useRef, useState } from 'react';

interface Props {
  genres: string[];
  value: string;
  onChange: (g: string) => void;
}

export default function GenreDial({ genres, value, onChange }: Props) {
  const items: { value: string; label: string }[] = [
    { value: '', label: 'همه' },
    ...genres.map((g) => ({ value: g, label: g })),
  ];

  const currentIndex = Math.max(
    0,
    items.findIndex((it) => it.value === value)
  );
  const n = items.length;

  const offset = (i: number) => {
    if (n <= 1) return 0;
    return ((i - currentIndex + n + n / 2) % n) - n / 2;
  };

  const selectIndex = (i: number) => {
    if (i >= 0 && i < items.length) {
      onChange(items[i].value);
    }
  };

  const turn = (step: number) => {
    const next = (currentIndex + step + n) % n;
    selectIndex(next);
  };

  const dialRef = useRef<HTMLDivElement>(null);
  const startXRef = useRef<number | null>(null);

  const onPointerDown = (e: React.PointerEvent) => {
    startXRef.current = e.clientX;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (startXRef.current === null) return;
    const dx = e.clientX - startXRef.current;
    if (Math.abs(dx) > 25) {
      turn(dx < 0 ? 1 : -1);
    }
    startXRef.current = null;
  };
  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    turn(e.deltaY > 0 ? 1 : -1);
  };

  return (
    <div className="genre">
      <button
        type="button"
        className="dial-swap"
        aria-label="Next genre"
        onClick={() => turn(1)}
      >
        ⇄
      </button>
      <div
        ref={dialRef}
        className="dial"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
      >
        {items.map((item, i) => {
          const d = offset(i);
          return (
            <span
              key={item.value || '__all'}
              className={item.value === '' || /[\u0600-\u06FF]/.test(item.label) ? 'fa' : ''}
              style={{
                transform: `translateX(${d * 74}px) rotateY(${d * 32}deg)`,
                opacity: d === 0 ? 1 : Math.abs(d) === 1 ? 0.22 : 0,
                pointerEvents: Math.abs(d) > 1 ? 'none' : 'auto',
              }}
              onClick={() => selectIndex(i)}
            >
              {item.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}