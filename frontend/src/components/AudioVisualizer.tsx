interface Props {
  clipLength: number;
  playSec: number;
  allSteps: number[];
  isPlaying: boolean;
  playKey: number;
  onAdvance?: () => void;
}

function stepWidths(steps: number[]): number[] {
  if (steps.length === 0) return [];
  const min = steps[0];
  const max = steps[steps.length - 1];
  if (max <= min) return steps.map(() => 100);
  return steps.map((s) => {
    if (s === min) return 16;
    const ratio = Math.log(s / min) / Math.log(max / min);
    return 16 + ratio * 84;
  });
}

function findStepIdx(steps: number[], target: number): number {
  for (let i = 0; i < steps.length; i++) {
    if (Math.abs(steps[i] - target) < 0.001) return i;
  }
  return -1;
}

export default function AudioVisualizer({
  clipLength,
  playSec,
  allSteps,
  isPlaying,
  playKey,
  onAdvance,
}: Props) {
  const widths = stepWidths(allSteps);
  const currentIdx = findStepIdx(allSteps, clipLength);
  const unlockedWidth = currentIdx >= 0 ? widths[currentIdx] : 16;
  const markPct = Math.min(unlockedWidth, 96);

  return (
    <div className="viz-wrap">
      <button
        type="button"
        className="bar"
        onClick={onAdvance}
        aria-label="Unlock more time"
      >
        {/* Light fill = unlocked region */}
        <span
          className="bar-light"
          style={{ width: `${unlockedWidth}%` }}
        />

        {/* Full fill = animates during playback from 0 to unlockedWidth */}
        {playKey > 0 && (
          <span
            key={`full-${playKey}`}
            className="bar-full"
            style={{
              ['--target-width' as any]: `${unlockedWidth}%`,
              animationDuration: `${playSec}s`,
            }}
          />
        )}

        {/* Divider marks for passed steps */}
        {allSteps.slice(0, currentIdx).map((_, i) => (
          <i key={i} style={{ left: `${widths[i]}%` }} />
        ))}
      </button>
      <div className="mark-wrap">
        <span className="mark" style={{ left: `${markPct}%` }}>
          {clipLength}s
        </span>
      </div>
    </div>
  );
}