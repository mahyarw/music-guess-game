import { useEffect, useMemo, useRef } from 'react';

interface Props {
  clipIndex: number;
  allSteps: number[];
  allPlaySecs: number[];
  audioRef: React.RefObject<HTMLAudioElement | null>;
  startSecRef: React.RefObject<number>;
  pausedByTimerRef: React.RefObject<boolean>;
  onAdvance?: () => void;
}

function stepWidths(steps: number[]): number[] {
  if (steps.length === 0) return [];
  if (steps.length === 1) return [96];

  // Delta of each step (step 0 = its own value, others = delta from previous)
  const deltas = steps.map((s, i) => (i === 0 ? s : s - steps[i - 1]));

  // sqrt compression: keeps small segments visible but proportional
  const scaled = deltas.map((d) => Math.sqrt(Math.max(d, 0)));
  const total = scaled.reduce((a, b) => a + b, 0);
  if (total === 0) return steps.map(() => 96 / steps.length);

  let cum = 0;
  return scaled.map((w) => {
    cum += w;
    return (cum / total) * 96;
  });
}

function audioPosToBarPct(
  pos: number,
  allPlaySecs: number[],
  widths: number[]
): number {
  if (pos <= 0 || allPlaySecs.length === 0) return 0;
  for (let i = 0; i < allPlaySecs.length; i++) {
    const prevPlay = i === 0 ? 0 : allPlaySecs[i - 1];
    const prevWidth = i === 0 ? 0 : widths[i - 1];
    if (pos <= allPlaySecs[i]) {
      const segLen = allPlaySecs[i] - prevPlay;
      const segProgress = segLen > 0 ? (pos - prevPlay) / segLen : 1;
      return prevWidth + segProgress * (widths[i] - prevWidth);
    }
  }
  return widths[widths.length - 1] ?? 96;
}

export default function AudioVisualizer({
  clipIndex,
  allSteps,
  allPlaySecs,
  audioRef,
  startSecRef,
  pausedByTimerRef,
  onAdvance,
}: Props) {
  const fillRef = useRef<HTMLSpanElement>(null);
  const wasPausedRef = useRef(false);

  const widths = useMemo(() => stepWidths(allSteps), [allSteps]);
  const unlockedWidth = widths[clipIndex] ?? 16;

  useEffect(() => {
    let rafId: number;
    const tick = () => {
      const paused = pausedByTimerRef.current ?? false;
      const wasPaused = wasPausedRef.current;
      const audio = audioRef.current;
      const fill = fillRef.current;

      if (paused && !wasPaused) {
        if (fill) fill.style.transform = `scaleX(${unlockedWidth / 100})`;
      } else if (!paused && audio && fill) {
        const ct = audio.currentTime;
        if (isFinite(ct)) {
          const startSec = startSecRef.current ?? 0;
          const pos = Math.max(0, ct - startSec);
          const pct = Math.min(
            audioPosToBarPct(pos, allPlaySecs, widths),
            unlockedWidth
          );
          fill.style.transform = `scaleX(${pct / 100})`;
        }
      }

      wasPausedRef.current = paused;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [audioRef, startSecRef, pausedByTimerRef, unlockedWidth, allPlaySecs, widths]);

  return (
    <div className="viz-wrap">
      <button
        type="button"
        className="bar"
        onClick={onAdvance}
        aria-label="Unlock more time"
      >
        <span className="bar-light" style={{ width: `${unlockedWidth}%` }} />
        <span ref={fillRef} className="bar-full" />
        {allSteps.slice(0, clipIndex).map((_, i) => (
          <i key={i} style={{ left: `${widths[i]}%` }} />
        ))}
      </button>
      <div className="mark-wrap">
        <span className="mark" style={{ left: `${unlockedWidth}%` }}>
          {allSteps[clipIndex]}s
        </span>
      </div>
    </div>
  );
}