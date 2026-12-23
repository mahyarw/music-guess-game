import { useEffect, useRef } from 'react';

interface Props {
  genres: string[];
  value: string;
  onChange: (g: string) => void;
}

const STEP_PX = 40;      // هر چند پیکسل حرکت = یک گزینه
const SWIPE_PX = 25;     // حداقل حرکت برای اینکه یک swipe کوتاه هم بشماره

export default function GenreDial({ genres, value, onChange }: Props) {
  const items: { value: string; label: string }[] = [
    { value: '', label: 'همه' },
    ...genres.map((g) => ({ value: g, label: g })),
  ];
  const n = items.length;

  const currentIndex = Math.max(
    0,
    items.findIndex((it) => it.value === value)
  );

  // مرجع ایندکس فعلی برای drag سریع (تا وقتی پراپ هنوز آپدیت نشده)
  const currentIdxRef = useRef(currentIndex);
  useEffect(() => {
    currentIdxRef.current = currentIndex;
  }, [currentIndex]);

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
    const from = currentIdxRef.current;
    const next = (from + step + n) % n;
    currentIdxRef.current = next;    // فوری sync کن برای حرکت‌های پی‌درپی
    onChange(items[next].value);
  };

  // ---- drag state ----
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    anchorX: number;
    moved: boolean;
  } | null>(null);

  // جلوگیری از اینکه click بعد از drag هم اجرا بشه
  const suppressClickRef = useRef(false);

  const onPointerDown = (e: React.PointerEvent) => {
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      anchorX: e.clientX,
      moved: false,
    };
    suppressClickRef.current = false;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;

    const delta = e.clientX - d.anchorX;
    if (Math.abs(delta) >= STEP_PX) {
      // چپ = بعدی، راست = قبلی  (مثل قبل)
      const dir = delta < 0 ? 1 : -1;
      turn(dir);
      d.anchorX = e.clientX;   // ← anchor آپدیت می‌شه → drag طولانی = چند گزینه
      d.moved = true;
    }
  };

  const finishDrag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;

    // اگه حرکت خیلی کوتاه بود و هیچ turn نزده بود → مثل قبل یک swipe کوتاه حساب کن
    if (!d.moved) {
      const dx = e.clientX - d.startX;
      if (Math.abs(dx) >= SWIPE_PX) {
        turn(dx < 0 ? 1 : -1);
        d.moved = true;
      }
    }

    // اگه درگ شده بود، کلیک بعدی روی spanها رو نادیده بگیر
    suppressClickRef.current = d.moved;
    setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);

    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    dragRef.current = null;
  };

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    turn(e.deltaY > 0 ? 1 : -1);
  };

  const handleSpanClick = (i: number) => {
    if (suppressClickRef.current) return;
    selectIndex(i);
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
        className="dial"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onWheel={onWheel}
      >
        {items.map((item, i) => {
          const d = offset(i);
          return (
            <span
              key={item.value || '__all'}
              className={
                item.value === '' || /[\u0600-\u06FF]/.test(item.label) ? 'fa' : ''
              }
              style={{
                transform: `translateX(${d * 74}px) rotateY(${d * 32}deg)`,
                opacity: d === 0 ? 1 : Math.abs(d) === 1 ? 0.22 : 0,
                pointerEvents: Math.abs(d) > 1 ? 'none' : 'auto',
              }}
              onClick={() => handleSpanClick(i)}
            >
              {item.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}