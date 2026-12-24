import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import { fetchGenres, fetchRandomSong, fetchScoreTable } from './api';
import type { ScoreStep, SearchResult, Song, SongResult } from './types';
import SearchBar from './components/SearchBar';
import AudioVisualizer from './components/AudioVisualizer';
import ResultScreen from './components/ResultScreen';
import ArtistSearch from './components/ArtistSearch';
import GenreDial from './components/GenreDial';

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
  key: number;
}

function pickDifficultyForIndex(index: number): 'easy' | 'medium' | 'hard' | 'impossible' {
  if (index < 5) return 'easy';
  if (index < 7) return 'medium';
  if (index < 9) return 'easy';
  if (index === 9) return 'hard';
  if (index === 10) return 'impossible';
  const r = Math.random();
  if (r < 0.75) return 'easy';
  if (r < 0.90) return 'medium';
  if (r < 0.97) return 'hard';
  return 'impossible';
}

const PLAY_PATH = 'M4 5q0-7 6-3l32 20q4 4 0 8L10 50q-6 4-6-3z';
const PAUSE_PATH = 'M6 4h11v44H6zM29 4h11v44H29z';

export default function App() {
  const [scoreTable, setScoreTable] = useState<ScoreStep[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);

  const [gameState, setGameState] = useState<'setup' | 'playing' | 'finished'>('setup');
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [clipIndex, setClipIndex] = useState(0);
  const [totalScore, setTotalScore] = useState(0);
  const [songIndex, setSongIndex] = useState(0);
  const [message, setMessage] = useState('');
  const [results, setResults] = useState<SongResult[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [revealInfo, setRevealInfo] = useState<{ song: Song | null; correct: boolean; earned: number } | null>(null);

  const audioRef = useRef<HTMLAudioElement>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const msgTimerRef = useRef<number | null>(null);
  const revealingRef = useRef(false);
  const playedSongIdsRef = useRef<number[]>([]);
  const fetchingRef = useRef(false);
  const pausedByTimerRef = useRef(false);
  const startSecRef = useRef(0);

  const allSteps = useMemo(() => scoreTable.map((s) => s.step_sec), [scoreTable]);
  const allPlaySecs = useMemo(() => scoreTable.map((s) => s.play_sec), [scoreTable]);

  useEffect(() => {
    fetchScoreTable().then(setScoreTable).catch(console.error);
    fetchGenres().then(setGenres).catch(console.error);
  }, []);

  useEffect(() => {
    const theme =
      gameState === 'playing' && currentSong
        ? currentSong.start_point.difficulty || 'easy'
        : filters.difficulty || 'easy';
    document.body.dataset.difficulty = theme;
  }, [gameState, currentSong, filters.difficulty]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onPlay = () => {
      pausedByTimerRef.current = false;
      setIsPlaying(true);
    };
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
    if (msgTimerRef.current) {
      window.clearTimeout(msgTimerRef.current);
      msgTimerRef.current = null;
    }
  };
  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    const onPop = () => {
      const audio = audioRef.current;
      if (audio) { audio.pause(); audio.currentTime = 0; }
      if (pauseTimerRef.current) { window.clearTimeout(pauseTimerRef.current); pauseTimerRef.current = null; }
      if (msgTimerRef.current) { window.clearTimeout(msgTimerRef.current); msgTimerRef.current = null; }
      revealingRef.current = false;
      setReveal(null);
      setRevealInfo(null);
      setMessage('');
      setGameState('setup');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const playRange = useCallback((fromSec: number, durationSec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (pauseTimerRef.current) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    pausedByTimerRef.current = false;
    audio.currentTime = fromSec;
    audio.play().catch(console.error);
    pauseTimerRef.current = window.setTimeout(() => {
      audio.pause();
      pausedByTimerRef.current = true;
    }, durationSec * 1000);
  }, []);

  const playContinuous = useCallback((fromSec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (pauseTimerRef.current) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    pausedByTimerRef.current = false;
    audio.currentTime = fromSec;
    audio.play().catch(console.error);
  }, []);

  const loadSong = useCallback(
    async (index: number, filterOverride?: Filters) => {
      if (fetchingRef.current) return;
      fetchingRef.current = true;
      try {
        const f = filterOverride ?? filters;
        const baseParams: Record<string, string | number | undefined> = {};
        if (f.genre) baseParams.genre = f.genre;
        if (f.yearFrom) baseParams.year_from = parseInt(f.yearFrom);
        if (f.yearTo) baseParams.year_to = parseInt(f.yearTo);
        if (f.artist) baseParams.artist = f.artist;

        const userDifficulty = f.difficulty;
        const desiredDifficulty = userDifficulty || pickDifficultyForIndex(index);

        const fetchWith = async (
          withDifficulty: boolean,
          extraExclude: number[] = []
        ): Promise<Song | null> => {
          const allExclude = [...playedSongIdsRef.current, ...extraExclude];
          const params: Record<string, string | number | undefined> = { ...baseParams };
          if (withDifficulty && desiredDifficulty) params.difficulty = desiredDifficulty;
          if (allExclude.length > 0) params.exclude_ids = allExclude.join(',');
          try {
            return await fetchRandomSong(params);
          } catch (err: any) {
            if (err?.response?.status === 404) return null;
            throw err;
          }
        };

        let song: Song | null = await fetchWith(true);
        if (!song && !userDifficulty) {
          song = await fetchWith(false);
        }

        let extraExclude: number[] = [];
        let attempts = 0;
        while (song && playedSongIdsRef.current.includes(song.id) && attempts < 5) {
          extraExclude.push(song.id);
          song = await fetchWith(true, extraExclude);
          if (!song && !userDifficulty) {
            song = await fetchWith(false, extraExclude);
          }
          attempts++;
        }

        if (!song) {
          if (index === 0) {
            alert('هیچ آهنگی با این فیلترها پیدا نشد');
            setGameState('setup');
          } else {
            if (pauseTimerRef.current) { window.clearTimeout(pauseTimerRef.current); pauseTimerRef.current = null; }
            const audio = audioRef.current;
            if (audio) { audio.pause(); audio.currentTime = 0; }
            setGameState('finished');
          }
          return;
        }

        if (playedSongIdsRef.current.includes(song.id)) {
          setGameState('finished');
          return;
        }

        playedSongIdsRef.current = [...playedSongIdsRef.current, song.id];
        startSecRef.current = song.start_point.start_sec;

        setCurrentSong(song);
        setClipIndex(0);
        setMessage('');

        const audio = audioRef.current;
        if (audio) {
          const filename = song.file_path.split('/').pop()!;
          const startSec = song.start_point.start_sec;
          const initialDur = scoreTable[0]?.play_sec ?? 0.3;
          audio.onloadedmetadata = () => playRange(startSec, initialDur);
          audio.src = `/audio/${encodeURIComponent(filename)}`;
          audio.load();
        }
      } catch (e: any) {
        console.error(e);
        setMessage('خطا در بارگذاری آهنگ');
      } finally {
        fetchingRef.current = false;
      }
    },
    [filters, scoreTable, playRange]
  );

  const stopAudio = () => {
    clearTimers();
    const audio = audioRef.current;
    if (audio) { audio.pause(); audio.currentTime = 0; }
    pausedByTimerRef.current = false;
  };

  const startRun = () => {
    clearTimers();
    stopAudio();
    revealingRef.current = false;
    playedSongIdsRef.current = [];
    fetchingRef.current = false;
    setTotalScore(0);
    setSongIndex(0);
    setResults([]);
    setReveal(null);
    setRevealInfo(null);
    setMessage('');
    setGameState('playing');
    if (!history.state?.inGame) {
      history.pushState({ inGame: true }, '');
    }
    loadSong(0);
  };

  // شروع مجدد با فیلتر جدید (از داخل صفحه‌ی بازی)
  const restartWithFilters = useCallback(
    (newFilters: Filters) => {
      clearTimers();
      stopAudio();
      revealingRef.current = false;
      playedSongIdsRef.current = [];
      fetchingRef.current = false;
      setTotalScore(0);
      setSongIndex(0);
      setResults([]);
      setReveal(null);
      setRevealInfo(null);
      setMessage('');
      setFilters(newFilters);
      setGameState('playing');
      loadSong(0, newFilters);
    },
    [loadSong]
  );

  const backToSetup = () => {
    if (history.state?.inGame) {
      history.back();
    } else {
      stopAudio();
      revealingRef.current = false;
      setReveal(null);
      setRevealInfo(null);
      setGameState('setup');
    }
  };

  const endRun = () => {
    stopAudio();
    revealingRef.current = false;
    setReveal(null);
    setRevealInfo(null);
    setGameState('finished');
  };

  const extendTo = (newIndex: number) => {
    if (reveal) return;
    if (newIndex <= clipIndex) return;
    if (!currentSong || !scoreTable[newIndex]) return;
    setClipIndex(newIndex);

    const audio = audioRef.current;
    if (audio && !audio.paused && !audio.ended) {
      const startSec = currentSong.start_point.start_sec;
      const newTotalDur = scoreTable[newIndex].play_sec;
      const elapsed = Math.max(0, audio.currentTime - startSec);
      const remaining = newTotalDur - elapsed;
      if (remaining > 0) {
        if (pauseTimerRef.current) {
          window.clearTimeout(pauseTimerRef.current);
        }
        pauseTimerRef.current = window.setTimeout(() => {
          audio.pause();
          pausedByTimerRef.current = true;
        }, remaining * 1000);
      }
    }
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !currentSong || !scoreTable[clipIndex]) return;

    if (isPlaying) {
      audio.pause();
      if (pauseTimerRef.current) {
        window.clearTimeout(pauseTimerRef.current);
        pauseTimerRef.current = null;
      }
      return;
    }

    const startSec = currentSong.start_point.start_sec;
    const totalDur = scoreTable[clipIndex].play_sec;
    playRange(startSec, totalDur);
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
      },
    ]);

    setRevealInfo({ song: currentSong, correct, earned });
    setReveal({ correct, earned, key: Date.now() });

    const fromSec = correct
      ? currentSong.start_point.start_sec + scoreTable[clipIndex].play_sec
      : currentSong.start_point.start_sec;
    playContinuous(fromSec);
  };

  const goNext = () => {
    revealingRef.current = false;
    setReveal(null);
    setRevealInfo(null);
    const nextIndex = songIndex + 1;
    setSongIndex(nextIndex);
    loadSong(nextIndex);
  };

  const handleGuess = (guess: SearchResult) => {
    if (reveal || revealingRef.current) return;
    if (!currentSong || !scoreTable[clipIndex]) return;

    if (guess.id === currentSong.id) {
      const earned = scoreTable[clipIndex].score;
      setTotalScore((s) => s + earned);
      finishSong(true, earned);
    } else {
      setMessage('اشتباهه!');
      if (navigator.vibrate) navigator.vibrate(120);
      if (msgTimerRef.current) window.clearTimeout(msgTimerRef.current);
      msgTimerRef.current = window.setTimeout(() => {
        setMessage((m) => (m === 'اشتباهه!' ? '' : m));
      }, 1800);
    }
  };

  const skipSong = () => {
    if (reveal || revealingRef.current) return;
    if (!currentSong) return;
    finishSong(false, 0);
  };

  const isLastStep = clipIndex >= scoreTable.length - 1;

  const advanceOrGiveUp = useCallback(() => {
    if (reveal || revealingRef.current) return;
    if (isLastStep) {
      skipSong();
    } else {
      extendTo(clipIndex + 1);
    }
  }, [reveal, isLastStep, clipIndex, currentSong, scoreTable]);

  const currentWorth = scoreTable[clipIndex]?.score ?? 0;
  const clipLength = scoreTable[clipIndex]?.step_sec ?? 0.1;

  const difficultyOptions = [
    { v: '', label: 'همه', color: '#19e070' },
    { v: 'easy', label: 'آسان', color: '#19e070' },
    { v: 'medium', label: 'متوسط', color: '#ff7518' },
    { v: 'hard', label: 'سخت', color: '#a866e8' },
    { v: 'impossible', label: 'غیر ممکن', color: '#ff2d55' },
  ];

  return (
    <div className="app" dir="ltr">
      <audio ref={audioRef} preload="auto" />

      {gameState === 'setup' && (
        <main>
          <div className="brand-wrap">
            <h1 className="brand">mahmadi</h1>
            <p className="brand-sub fa">اسم آهنگ رو سریع حدس بزن !</p>
          </div>

          <div className="setup-screen">
            <div className="levels">
              {difficultyOptions.map((d) => (
                <button
                  key={d.v || '__all'}
                  type="button"
                  className="fa"
                  style={{ ['--k' as any]: d.color } as React.CSSProperties}
                  aria-pressed={filters.difficulty === d.v}
                  onClick={() => setFilters({ ...filters, difficulty: d.v })}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <GenreDial
              genres={genres}
              value={filters.genre}
              onChange={(g) => setFilters({ ...filters, genre: g })}
            />

            <div className="year-row">
              <label className="year-field">
                <span className="fa">از سال</span>
                <input
                  type="number"
                  value={filters.yearFrom}
                  onChange={(e) => setFilters({ ...filters, yearFrom: e.target.value })}
                  placeholder="1980"
                />
              </label>
              <label className="year-field">
                <span className="fa">تا سال</span>
                <input
                  type="number"
                  value={filters.yearTo}
                  onChange={(e) => setFilters({ ...filters, yearTo: e.target.value })}
                  placeholder="2026"
                />
              </label>
            </div>

            <div className="setup-artist">
              <ArtistSearch
                value={filters.artist}
                onChange={(a) => setFilters({ ...filters, artist: a })}
              />
            </div>

            <button
              className="start-btn fa"
              onClick={startRun}
              disabled={scoreTable.length === 0}
            >
              ▶ شروع
            </button>
          </div>
        </main>
      )}

      {gameState === 'playing' && currentSong && !reveal && (
        <div className="game-screen">
          <div className="game-top">
            <button
              type="button"
              className="icon-btn"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                backToSetup();
              }}
              aria-label="Back"
            >
              ←
            </button>
            <div className="hud-pills">
              <span className="hud-pill">Track {songIndex + 1}</span>
              <span className="hud-pill">{totalScore.toLocaleString('en-US')} pts</span>
              <span className="hud-pill hud-worth">
                Worth {currentWorth.toLocaleString('en-US')}
              </span>
            </div>
            <button type="button" className="end-btn" onClick={endRun}>
              End
            </button>
          </div>

          <h1 className="brand">mahmadi</h1>

          <div className="game-top-content">

            <div className="levels">
              {difficultyOptions.map((d) => (
                <button
                  key={d.v || '__all'}
                  type="button"
                  className="fa"
                  style={{ ['--k' as any]: d.color } as React.CSSProperties}
                  aria-pressed={filters.difficulty === d.v}
                  onClick={() => restartWithFilters({ ...filters, difficulty: d.v })}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <GenreDial
              genres={genres}
              value={filters.genre}
              onChange={(g) => restartWithFilters({ ...filters, genre: g })}
            />
          </div>

          <AudioVisualizer
            clipIndex={clipIndex}
            allSteps={allSteps}
            allPlaySecs={allPlaySecs}
            audioRef={audioRef}
            startSecRef={startSecRef}
            pausedByTimerRef={pausedByTimerRef}
            onAdvance={advanceOrGiveUp}
          />

          <div className="player">
            <button
              type="button"
              className="play-btn"
              onClick={togglePlay}
              aria-label="Play"
            >
              <svg viewBox="0 0 46 52">
                <path d={isPlaying ? PAUSE_PATH : PLAY_PATH} />
              </svg>
            </button>
            <span className="play-time">{clipLength}s</span>
          </div>

          <div className="guess-row">
            <SearchBar onSelect={handleGuess} disabled={!currentSong} />
            <button
              type="button"
              className={`skip-btn ${isLastStep ? '' : 'fa'}`}
              onClick={advanceOrGiveUp}
            >
              {!isLastStep && (
                <svg viewBox="0 0 24 24" fill="currentColor" className="skip-icon">
                  <path d="M5 5l9 7-9 7V5zm10 0h3v14h-3V5z" />
                </svg>
              )}
              {isLastStep ? 'Give up' : 'رد کردن'}
            </button>
          </div>

          {message && <div className="toast fa" key={message}>{message}</div>}
        </div>
      )}

      {reveal && revealInfo && (
        <div
          className={`reveal-screen ${reveal.correct ? 'is-correct' : 'is-skip'}`}
          key={reveal.key}
        >
          <div className="reveal-status">
            {reveal.correct ? '✓ Correct!' : '⏭ Skipped'}
          </div>

          {revealInfo.song && (
            <div className="reveal-cover-wrap">
              <img
                src={`/api/game/cover/${revealInfo.song.id}`}
                alt=""
                className="reveal-cover"
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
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
            <div className="reveal-earned">
              +{reveal.earned.toLocaleString('en-US')}
            </div>
          )}

          <button className="reveal-next-btn" onClick={goNext}>
            Next track
          </button>
        </div>
      )}

      {gameState === 'finished' && (
        <ResultScreen
          results={results}
          totalScore={totalScore}
          runLength={results.length}
          onPlayAgain={() => setGameState('setup')}
        />
      )}
    </div>
  );
}