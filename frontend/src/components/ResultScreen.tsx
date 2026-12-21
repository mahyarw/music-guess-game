import type { SongResult } from '../types';

interface Props {
  results: SongResult[];
  totalScore: number;
  runLength: number;
  onPlayAgain: () => void;
}

export default function ResultScreen({ results, totalScore, runLength, onPlayAgain }: Props) {
  const maxScore = runLength * 10000;
  const pct = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;

  return (
    <div className="result-screen">
      <div className="result-hero">
        <div className="result-ring" style={{ ['--pct' as any]: `${pct}%` }}>
          <div className="result-ring-inner">
            <span className="result-score">{totalScore.toLocaleString()}</span>
            <span className="result-max">/ {maxScore.toLocaleString()}</span>
          </div>
        </div>
        <h1>Run complete</h1>
        <p className="result-sub">{pct}% of maximum score</p>
      </div>

      <div className="result-list">
        {results.map((r, i) => (
          <div key={i} className={`result-card ${r.correct ? 'ok' : 'skip'}`}>
            <div className="rc-index">{i + 1}</div>
            <div className="rc-info">
              <div className="rc-title">{r.title}</div>
              <div className="rc-artist">
                {r.artist}{r.year ? ` · ${r.year}` : ''}
              </div>
              <div className="rc-chips">
                <span className="chip">{r.clipLength}s heard</span>
                {r.wrongGuesses > 0 && (
                  <span className="chip chip-bad">-{r.wrongGuesses * 500} penalty</span>
                )}
              </div>
            </div>
            <div className="rc-right">
              <span className={`rc-badge ${r.correct ? 'ok' : 'skip'}`}>
                {r.correct ? '✓' : '⏭'}
              </span>
              <span className="rc-earned">+{r.earned.toLocaleString()}</span>
            </div>
          </div>
        ))}
      </div>

      <button className="neon-btn big" onClick={onPlayAgain}>
        Play Again
      </button>
    </div>
  );
}