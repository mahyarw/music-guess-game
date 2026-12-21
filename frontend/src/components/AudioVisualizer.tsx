interface Props {
  clipLength: number;
  allSteps: number[];
  isPlaying: boolean;
}

function toPos(sec: number): number {
  if (sec <= 0.1) return 3.5;
  if (sec >= 30) return 98.5;
  return 3.5 + (Math.log(sec / 0.1) / Math.log(30 / 0.1)) * 95;
}

export default function AudioVisualizer({ clipLength, allSteps, isPlaying }: Props) {
  const pct = Math.min(98.5, toPos(clipLength));

  return (
    <div className={`viz ${isPlaying ? 'viz-live' : ''}`}>
      <div className="viz-track">
        <div className="viz-segments">
          {allSteps.map((s, i) => (
            <span
              key={s}
              className={`viz-seg ${s <= clipLength ? 'on' : ''}`}
              style={{
                width: `${Math.max(4, toPos(allSteps[i + 1] ?? 30) - toPos(s))}%`,
              }}
            />
          ))}
        </div>
        <div className="viz-fill" style={{ width: `${pct}%` }} />
        <div className="viz-playhead" style={{ left: `${pct}%` }}>
          <span className="viz-line" />
          <span className="viz-tri" />
        </div>
        <span className="viz-current-float" style={{ left: `${pct}%` }}>
          {clipLength}s
        </span>
      </div>
      <div className="viz-ends">
        <span>0.1s</span>
        <span>30s</span>
      </div>
      {isPlaying && (
        <div className="eq" aria-hidden="true">
          <i /><i /><i /><i />
        </div>
      )}
    </div>
  );
}