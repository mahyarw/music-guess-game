import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { fetchGenres, fetchRandomSong, fetchScoreTable } from './api';
import type { ScoreStep, SearchResult, Song } from './types';
import SearchBar from './components/SearchBar';

const RUN_LENGTH = 5;
const WRONG_PENALTY = 500;
const AFTER_CORRECT_PLAY_SEC = 7;
const ADVANCE_DELAY_MS = 7500;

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

export default function App() {
  const [scoreTable, setScoreTable] = useState<ScoreStep[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);

  const [gameState, setGameState] = useState<'setup' | 'playing' | 'correct' | 'finished'>('setup');
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [clipIndex, setClipIndex] = useState(0);
  const [wrongGuesses, setWrongGuesses] = useState(0);
  const [totalScore, setTotalScore] = useState(0);
  const [songIndex, setSongIndex] = useState(0);
  const [selectedGuess, setSelectedGuess] = useState<SearchResult | null>(null);
  const [message, setMessage] = useState('');

  const audioRef = useRef<HTMLAudioElement>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    fetchScoreTable().then(setScoreTable).catch(console.error);
    fetchGenres().then(setGenres).catch(console.error);
  }, []);

  const clearTimers = () => {
    if (pauseTimerRef.current) { window.clearTimeout(pauseTimerRef.current); pauseTimerRef.current = null; }
    if (advanceTimerRef.current) { window.clearTimeout(advanceTimerRef.current); advanceTimerRef.current = null; }
  };
  useEffect(() => { return () => clearTimers(); }, []);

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
    setTotalScore(0);
    setSongIndex(0);
    setGameState('playing');
    loadSong();
  };

  const extendTo = (newIndex: number) => {
    if (newIndex <= clipIndex) return;
    if (!currentSong || !scoreTable[newIndex]) return;
    setClipIndex(newIndex);
    playRange(currentSong.start_point.start_sec, scoreTable[newIndex].step_sec);
  };

  const replayClip = () => {
    if (!currentSong || !scoreTable[clipIndex]) return;
    playRange(currentSong.start_point.start_sec, scoreTable[clipIndex].step_sec);
  };

  const confirmGuess = () => {
    if (!selectedGuess || !currentSong || !scoreTable[clipIndex]) return;

    if (selectedGuess.id === currentSong.id) {
      const basePotential = scoreTable[clipIndex].score;
      const earned = Math.max(0, basePotential - wrongGuesses * WRONG_PENALTY);
      setTotalScore((s) => s + earned);
      setGameState('correct');

      const audio = audioRef.current;
      if (audio) {
        const startFrom = currentSong.start_point.start_sec + scoreTable[clipIndex].step_sec;
        playRange(startFrom, AFTER_CORRECT_PLAY_SEC);
      }

      advanceTimerRef.current = window.setTimeout(() => {
        const nextIndex = songIndex + 1;
        if (nextIndex >= RUN_LENGTH) {
          setGameState('finished');
        } else {
          setSongIndex(nextIndex);
          setGameState('playing');
          loadSong();
        }
      }, ADVANCE_DELAY_MS);
    } else {
      setWrongGuesses((w) => w + 1);
      setMessage(`Wrong! -${WRONG_PENALTY} points.`);
      setSelectedGuess(null);
    }
  };

  const skipSong = () => {
    const nextIndex = songIndex + 1;
    if (nextIndex >= RUN_LENGTH) {
      setGameState('finished');
    } else {
      setSongIndex(nextIndex);
      loadSong();
    }
  };

  const basePotential = scoreTable[clipIndex]?.score ?? 0;
  const currentWorth = Math.max(0, basePotential - wrongGuesses * WRONG_PENALTY);

  return (
    <div className="app">
      <audio ref={audioRef} preload="auto" />

      {gameState === 'setup' && (
        <div className="setup-screen">
          <h1>🎵 Music Guess Game</h1>
          <p className="subtitle">
            Listen to a clip, guess the song. Extend to hear more, but earn fewer points.
          </p>

          <div className="filters">
            <label>
              Genre
              <select value={filters.genre} onChange={(e) => setFilters({ ...filters, genre: e.target.value })}>
                <option value="">Any</option>
                {genres.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </label>
            <label>
              Year from
              <input type="number" value={filters.yearFrom}
                onChange={(e) => setFilters({ ...filters, yearFrom: e.target.value })}
                placeholder="1980" min="1900" max="2100" />
            </label>
            <label>
              Year to
              <input type="number" value={filters.yearTo}
                onChange={(e) => setFilters({ ...filters, yearTo: e.target.value })}
                placeholder="2026" min="1900" max="2100" />
            </label>
            <label>
              Artist
              <input type="text" value={filters.artist}
                onChange={(e) => setFilters({ ...filters, artist: e.target.value })}
                placeholder="Any" />
            </label>
            <label>
              Difficulty
              <select value={filters.difficulty}
                onChange={(e) => setFilters({ ...filters, difficulty: e.target.value })}>
                <option value="">Any</option>
                <option value="easy">Easy (chorus)</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </label>
          </div>

          <button className="primary-btn" onClick={startRun} disabled={scoreTable.length === 0}>
            Start Run ({RUN_LENGTH} songs)
          </button>
        </div>
      )}

      {gameState === 'playing' && currentSong && (
        <div className="game-screen">
          <div className="hud">
            <div className="hud-item">
              <span className="hud-label">Song</span>
              <span className="hud-value">{songIndex + 1} / {RUN_LENGTH}</span>
            </div>
            <div className="hud-item">
              <span className="hud-label">Total</span>
              <span className="hud-value">{totalScore}</span>
            </div>
            <div className="hud-item">
              <span className="hud-label">Worth now</span>
              <span className="hud-value">{currentWorth}</span>
            </div>
          </div>

          <div className="play-controls">
            <button className="secondary-btn" onClick={replayClip}>
              ▶ Play {scoreTable[clipIndex]?.step_sec}s
            </button>
            <button className="secondary-btn" onClick={skipSong}>
              ⏭ Skip
            </button>
          </div>

          <div className="clip-steps">
            {scoreTable.map((step, i) => (
              <button
                key={step.step_sec}
                className={`step-btn ${i === clipIndex ? 'active' : ''} ${i < clipIndex ? 'used' : ''}`}
                onClick={() => extendTo(i)}
                disabled={i <= clipIndex}
              >
                {step.step_sec}s
                <span className="step-score">{step.score}</span>
              </button>
            ))}
          </div>

          {message && <div className="message">{message}</div>}

          <SearchBar onSelect={setSelectedGuess} disabled={!currentSong} />

          {selectedGuess && (
            <div className="selected-guess">
              <div>
                <strong>{selectedGuess.title}</strong>
                <div className="selected-guess-meta">{selectedGuess.artist}</div>
              </div>
              <button className="primary-btn" onClick={confirmGuess}>Confirm Guess</button>
            </div>
          )}
        </div>
      )}

      {gameState === 'correct' && currentSong && (
        <div className="correct-screen">
          <div className="correct-badge">✓ Correct!</div>
          <h2>{currentSong.title}</h2>
          <p className="artist">{currentSong.artist}</p>
          {currentSong.year && <p className="year">{currentSong.year}</p>}
          <p className="hint">Loading next song...</p>
        </div>
      )}

      {gameState === 'finished' && (
        <div className="finished-screen">
          <h1>🏁 Run complete</h1>
          <p className="final-score">Final score: <strong>{totalScore}</strong></p>
          <p className="final-score-max">out of {RUN_LENGTH * 10000} max</p>
          <button className="primary-btn" onClick={() => setGameState('setup')}>
            Play Again
          </button>
        </div>
      )}
    </div>
  );
}