interface Props {
  clipLength: number;
  allSteps: number[];
  isPlaying: boolean;
}

const TRACK_START = 2;
const TRACK_END = 98;

function toPos(sec: number): number {
  if (sec <= 0.1) return TRACK_START;
  if (sec >= 30) return TRACK_END;
  return TRACK_START + (Math.log(sec / 0.1) / Math.log(30 / 0.1)) * (TRACK_END - TRACK_START);
}

export default function AudioVisualizer({ clipLength, allSteps, isPlaying }: Props) {
  const pct = Math.min(TRACK_END, toPos(clipLength));
  const fillWidth = Math.max(3, pct);

  return (
    <div className={`viz ${isPlaying ? 'viz-live' : ''}`}>
      <div className="viz-track">
        <div className="viz-segments">
          {allSteps.map((s, i) => {
            const left = toPos(s);
            const right = toPos(allSteps[i + 1] ?? 30);
            const width = Math.max(0.6, right - left);
            return (
              <span
                key={s}
                className={`viz-seg ${s <= clipLength ? 'on' : ''}`}
                style={{ left: `${left}%`, width: `${width}%` }}
              />
            );
          })}
        </div>

        <div className="viz-fill" style={{ left: 0, width: `${fillWidth}%` }} />

        <div className="viz-playhead" style={{ left: `${pct}%` }}>
          <span className="viz-line" />
          <span className="viz-tri" />
        </div>

        <span className="viz-current-float" style={{ left: `${pct}%` }}>
          {clipLength}s
        </span>
      </div>

      <div className="viz-ends">
        <span />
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