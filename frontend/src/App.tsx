import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { fetchGenres, fetchRandomSong, fetchScoreTable } from './api';
import type { ScoreStep, SearchResult, Song, SongResult } from './types';
import SearchBar from './components/SearchBar';
import AudioVisualizer from './components/AudioVisualizer';
import ResultScreen from './components/ResultScreen';

const RUN_LENGTH = 5;
const WRONG_PENALTY = 500;
const REVEAL_CORRECT_SEC = 7;
const REVEAL_CORRECT_MS = 7500;
const REVEAL_SKIP_SEC = 5;
const REVEAL_SKIP_MS = 5500;

interface Filters {
  genre: string;
  yearFrom: string;
  yearTo: string;
  artist: string;
  difficulty: string;
}

const DEFAULT_FILTERS: Filters = {
  genre: '',
  yearFrom: '',
  yearTo: '',
  artist: '',
  difficulty: '',
};

interface Reveal {
  correct: boolean;
  earned: number;
  duration: number;
  key: number;
}

function tierForIndex(i: number): string {
  if (i === 0) return 'tier-green';
  if (i <= 2) return 'tier-amber';
  if (i <= 4) return 'tier-orange';
  if (i <= 6) return 'tier-red';
  return 'tier-purple';
}

export default function App() {
  const [scoreTable, setScoreTable] = useState<ScoreStep[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);

  const [gameState, setGameState] = useState<'setup' | 'playing' | 'finished'>('setup');
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [clipIndex, setClipIndex] = useState(0);
  const [wrongGuesses, setWrongGuesses] = useState(0);
  const [totalScore, setTotalScore] = useState(0);
  const [songIndex, setSongIndex] = useState(0);
  const [selectedGuess, setSelectedGuess] = useState<SearchResult | null>(null);
  const [message, setMessage] = useState('');
  const [results, setResults] = useState<SongResult[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [revealInfo, setRevealInfo] = useState<{ song: Song | null; correct: boolean; earned: number } | null>(null);

  const audioRef = useRef<HTMLAudioElement>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const revealingRef = useRef(false);

  useEffect(() => {
    fetchScoreTable().then(setScoreTable).catch(console.error);
    fetchGenres().then(setGenres).catch(console.error);
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => setIsPlaying(false);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
    };
  }, []);

  const clearTimers = () => {
    if (pauseTimerRef.current) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    if (advanceTimerRef.current) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  };
  useEffect(() => () => clearTimers(), []);

  const playRange = useCallback((fromSec: number, durationSec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (pauseTimerRef.current) window.clearTimeout(pauseTimerRef.current);
    audio.currentTime = fromSec;
    audio.play().catch(console.error);
    pauseTimerRef.current = window.setTimeout(() => audio.pause(), durationSec * 1000);
  }, []);

  const loadSong = useCallback(async () => {
    try {
      const params: Record<string, string | number | undefined> = {};
      if (filters.genre) params.genre = filters.genre;
      if (filters.yearFrom) params.year_from = parseInt(filters.yearFrom);
      if (filters.yearTo) params.year_to = parseInt(filters.yearTo);
      if (filters.artist) params.artist = filters.artist;
      if (filters.difficulty) params.difficulty = filters.difficulty;

      const song = await fetchRandomSong(params);
      setCurrentSong(song);
      setClipIndex(0);
      setWrongGuesses(0);
      setSelectedGuess(null);
      setMessage('');

      const audio = audioRef.current;
      if (audio) {
        const filename = song.file_path.split('/').pop()!;
        const startSec = song.start_point.start_sec;
        const initialDur = scoreTable[0]?.step_sec ?? 0.1;
        audio.onloadedmetadata = () => playRange(startSec, initialDur);
        audio.src = `/audio/${encodeURIComponent(filename)}`;
        audio.load();
      }
    } catch (e: any) {
      console.error(e);
      setMessage('Error loading song: ' + (e?.response?.data?.detail ?? e.message));
    }
  }, [filters, scoreTable, playRange]);

  const startRun = () => {
    clearTimers();
    revealingRef.current = false;
    setTotalScore(0);
    setSongIndex(0);
    setResults([]);
    setReveal(null);
    setRevealInfo(null);
    setGameState('playing');
    loadSong();
  };

  const extendTo = (newIndex: number) => {
    if (reveal) return;
    if (newIndex <= clipIndex) return;
    if (!currentSong || !scoreTable[newIndex]) return;
    setClipIndex(newIndex);
    playRange(currentSong.start_point.start_sec, scoreTable[newIndex].step_sec);
  };

  const replayClip = () => {
    if (reveal) return;
    if (!currentSong || !scoreTable[clipIndex]) return;
    playRange(currentSong.start_point.start_sec, scoreTable[clipIndex].step_sec);
  };

  const finishSong = (correct: boolean, earned: number) => {
    if (revealingRef.current || !currentSong) return;
    revealingRef.current = true;

    setResults((prev) => [
      ...prev,
      {
        songId: currentSong.id,
        title: currentSong.title,
        artist: currentSong.artist,
        year: currentSong.year,
        correct,
        skipped: !correct,
        earned,
        clipLength: scoreTable[clipIndex].step_sec,
        wrongGuesses,
      },
    ]);

    setRevealInfo({ song: currentSong, correct, earned });
    setReveal({
      correct,
      earned,
      duration: correct ? REVEAL_CORRECT_MS : REVEAL_SKIP_MS,
      key: Date.now(),
    });
    playRange(
      currentSong.start_point.start_sec,
      correct ? REVEAL_CORRECT_SEC : REVEAL_SKIP_SEC
    );

    advanceTimerRef.current = window.setTimeout(() => {
      revealingRef.current = false;
      setReveal(null);
      setRevealInfo(null);
      const nextIndex = songIndex + 1;
      if (nextIndex >= RUN_LENGTH) {
        setGameState('finished');
      } else {
        setSongIndex(nextIndex);
        loadSong();
      }
    }, correct ? REVEAL_CORRECT_MS : REVEAL_SKIP_MS);
  };

  const confirmGuess = () => {
    if (reveal || revealingRef.current) return;
    if (!selectedGuess || !currentSong || !scoreTable[clipIndex]) return;

    if (selectedGuess.id === currentSong.id) {
      const earned = Math.max(0, scoreTable[clipIndex].score - wrongGuesses * WRONG_PENALTY);
      setTotalScore((s) => s + earned);
      finishSong(true, earned);
    } else {
      setWrongGuesses((w) => w + 1);
      setMessage(`Not quite. -${WRONG_PENALTY} points.`);
      setSelectedGuess(null);
      if (navigator.vibrate) navigator.vibrate(120);
    }
  };

  const skipSong = () => {
    if (reveal || revealingRef.current) return;
    if (!currentSong) return;
    finishSong(false, 0);
  };

  const basePotential = scoreTable[clipIndex]?.score ?? 0;
  const currentWorth = Math.max(0, basePotential - wrongGuesses * WRONG_PENALTY);
  const clipLength = scoreTable[clipIndex]?.step_sec ?? 0.1;

  return (
    <div className="app">
      <audio ref={audioRef} preload="auto" />

      {gameState === 'setup' && (
        <div className="setup-screen">
          <div className="brand-wrap">
            <h1 className="brand">mahmadi</h1>
            <p className="brand-sub">Guess the track from 0.1 seconds</p>
          </div>

          <div className="setup-card">
            <div className="pill-row">
              <button
                type="button"
                className="icon-pill"
                title="Any genre"
                onClick={() => setFilters({ ...filters, genre: '' })}
              >
                ⇄
              </button>
              <span
                className={`pill neutral ${filters.genre === '' ? 'active' : ''}`}
                onClick={() => setFilters({ ...filters, genre: '' })}
              >
                All genres
              </span>
              {genres.slice(0, 6).map((g) => (
                <span
                  key={g}
                  className={`pill neutral ${filters.genre === g ? 'active' : ''}`}
                  onClick={() => setFilters({ ...filters, genre: g })}
                >
                  {g}
                </span>
              ))}
            </div>

            <div className="pill-row">
              {[
                { v: '', label: 'Any' },
                { v: 'easy', label: 'Easy' },
                { v: 'medium', label: 'Medium' },
                { v: 'hard', label: 'Hard' },
              ].map((d, idx) => (
                <span
                  key={d.v}
                  className={`pill ${tierForIndex(idx)} ${filters.difficulty === d.v ? 'active' : ''}`}
                  onClick={() => setFilters({ ...filters, difficulty: d.v })}
                >
                  {d.label}
                </span>
              ))}
            </div>

            <div className="filter-grid">
              <label>
                <span>Year from</span>
                <input
                  type="number"
                  value={filters.yearFrom}
                  onChange={(e) => setFilters({ ...filters, yearFrom: e.target.value })}
                  placeholder="1980"
                />
              </label>
              <label>
                <span>Year to</span>
                <input
                  type="number"
                  value={filters.yearTo}
                  onChange={(e) => setFilters({ ...filters, yearTo: e.target.value })}
                  placeholder="2026"
                />
              </label>
              <label className="span-2">
                <span>Artist</span>
                <input
                  type="text"
                  value={filters.artist}
                  onChange={(e) => setFilters({ ...filters, artist: e.target.value })}
                  placeholder="Any artist"
                />
              </label>
            </div>
          </div>

          <button className="neon-btn big" onClick={startRun} disabled={scoreTable.length === 0}>
            ▶ Start Run · {RUN_LENGTH} tracks
          </button>
        </div>
      )}

      {gameState === 'playing' && currentSong && !reveal && (
        <div className="game-screen">
          <div className="top-hud">
            <button className="hud-back" onClick={() => setGameState('setup')} aria-label="Back">
              ←
            </button>
            <div className="hud-pills">
              <span className="hud-pill">Track {songIndex + 1}/{RUN_LENGTH}</span>
              <span className="hud-pill hud-total">{totalScore.toLocaleString()} pts</span>
              <span className="hud-pill hud-worth">{currentWorth.toLocaleString()}</span>
            </div>
          </div>

          <div className="center-stage">
            <div className="brand-mini">mahmadi</div>

            <div className="pill-row steps-row">
              {scoreTable.map((step, i) => {
                const isActive = i === clipIndex;
                const isPast = i < clipIndex;
                return (
                  <button
                    key={step.step_sec}
                    type="button"
                    className={`pill step-pill ${tierForIndex(i)} ${isActive ? 'active' : ''} ${isPast ? 'past' : ''}`}
                    onClick={() => extendTo(i)}
                    disabled={i <= clipIndex}
                  >
                    {step.step_sec}s
                  </button>
                );
              })}
            </div>

            <AudioVisualizer
              clipLength={clipLength}
              allSteps={scoreTable.map((s) => s.step_sec)}
              isPlaying={isPlaying}
            />

            <div className="play-cluster">
              <button
                type="button"
                className={`play-orb ${isPlaying ? 'is-playing' : ''}`}
                onClick={replayClip}
                aria-label="Play clip"
              >
                <svg viewBox="0 0 24 24" className="orb-icon">
                  {isPlaying ? (
                    <rect x="6" y="5" width="4" height="14" rx="1" />
                  ) : (
                    <path d="M8 5.5v13l11-6.5-11-6.5z" />
                  )}
                </svg>
              </button>
              <div className="orb-duration">{clipLength}s</div>
            </div>

            {message && (
              <div className="toast toast-wrong" key={message}>
                {message}
              </div>
            )}

            {selectedGuess && (
              <div className="guess-card">
                <div className="guess-info">
                  <div className="guess-title">{selectedGuess.title}</div>
                  <div className="guess-artist">{selectedGuess.artist}</div>
                </div>
                <button className="confirm-btn" onClick={confirmGuess}>
                  Confirm
                </button>
              </div>
            )}
          </div>

          <div className="bottom-bar">
            <SearchBar
              onSelect={(s) => {
                setSelectedGuess(s);
                setMessage('');
              }}
              disabled={!currentSong}
            />
            <button type="button" className="skip-btn" onClick={skipSong}>
              <svg viewBox="0 0 24 24" fill="currentColor" className="skip-icon">
                <path d="M5 5l9 7-9 7V5zm10 0h3v14h-3V5z" />
              </svg>
              Skip
            </button>
          </div>
        </div>
      )}

      {reveal && revealInfo && (
        <div
          className={`reveal-screen ${reveal.correct ? 'is-correct' : 'is-skip'}`}
          key={reveal.key}
        >
          <div className="reveal-glow" />
          <div className="reveal-status">
            {reveal.correct ? '✓ Correct!' : '⏭ Skipped'}
          </div>

          {revealInfo.song && (
            <div className="reveal-cover-wrap">
              <img
                src={`/api/game/cover/${revealInfo.song.id}`}
                alt=""
                className="reveal-cover"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              <span className="reveal-cover-fallback">
                {revealInfo.song.title.slice(0, 1).toUpperCase()}
              </span>
            </div>
          )}

          <div className="reveal-song">
            <div className="reveal-title">{revealInfo.song?.title}</div>
            <div className="reveal-artist">{revealInfo.song?.artist}</div>
            {revealInfo.song?.year && (
              <div className="reveal-year">{revealInfo.song.year}</div>
            )}
          </div>

          {reveal.correct && (
            <div className="reveal-earned">+{reveal.earned.toLocaleString()}</div>
          )}

          <div className="reveal-progress-wrap">
            <div
              className="reveal-progress"
              style={{ animationDuration: `${reveal.duration}ms` }}
            />
          </div>
          <div className="reveal-next">Next track coming up…</div>
        </div>
      )}

      {gameState === 'finished' && (
        <ResultScreen
          results={results}
          totalScore={totalScore}
          runLength={RUN_LENGTH}
          onPlayAgain={() => setGameState('setup')}
        />
      )}
    </div>
  );
}