import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { fetchGenres, fetchRandomSong, fetchScoreTable } from './api';
import type { ScoreStep, SearchResult, Song, SongResult } from './types';
import SearchBar from './components/SearchBar';
import AudioVisualizer from './components/AudioVisualizer';
import ResultScreen from './components/ResultScreen';
import ArtistSearch from './components/ArtistSearch';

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

function tierForIndex(i: number): string {
  if (i === 0) return 'tier-green';
  if (i <= 2) return 'tier-amber';
  if (i <= 4) return 'tier-orange';
  if (i <= 6) return 'tier-red';
  return 'tier-purple';
}

function pickDifficultyForIndex(index: number): 'easy' | 'medium' | 'hard' {
  if (index < 5) return 'easy';
  if (index < 7) return 'medium';
  if (index < 9) return 'easy';
  if (index === 9) return 'hard';
  const r = Math.random();
  if (r < 0.8) return 'easy';
  if (r < 0.95) return 'medium';
  return 'hard';
}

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
    if (msgTimerRef.current) {
      window.clearTimeout(msgTimerRef.current);
      msgTimerRef.current = null;
    }
  };
  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    const onPop = () => {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      if (pauseTimerRef.current) {
        window.clearTimeout(pauseTimerRef.current);
        pauseTimerRef.current = null;
      }
      if (msgTimerRef.current) {
        window.clearTimeout(msgTimerRef.current);
        msgTimerRef.current = null;
      }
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
    if (pauseTimerRef.current) window.clearTimeout(pauseTimerRef.current);
    audio.currentTime = fromSec;
    audio.play().catch(console.error);
    pauseTimerRef.current = window.setTimeout(() => audio.pause(), durationSec * 1000);
  }, []);

  const playContinuous = useCallback((fromSec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (pauseTimerRef.current) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    audio.currentTime = fromSec;
    audio.play().catch(console.error);
  }, []);

  const loadSong = useCallback(
    async (index: number) => {
      if (fetchingRef.current) {
        console.log('[loadSong] already fetching, skip');
        return;
      }
      fetchingRef.current = true;
      try {
        const baseParams: Record<string, string | number | undefined> = {};
        if (filters.genre) baseParams.genre = filters.genre;
        if (filters.yearFrom) baseParams.year_from = parseInt(filters.yearFrom);
        if (filters.yearTo) baseParams.year_to = parseInt(filters.yearTo);
        if (filters.artist) baseParams.artist = filters.artist;

        const userDifficulty = filters.difficulty;
        const patternDifficulty = pickDifficultyForIndex(index);
        const desiredDifficulty = userDifficulty || patternDifficulty;

        console.log(
          '[loadSong] index=', index,
          'played=', playedSongIdsRef.current,
          'desiredDifficulty=', desiredDifficulty
        );

        const fetchWith = async (
          withDifficulty: boolean,
          extraExclude: number[] = []
        ): Promise<Song | null> => {
          const allExclude = [...playedSongIdsRef.current, ...extraExclude];
          const params: Record<string, string | number | undefined> = { ...baseParams };
          if (withDifficulty && desiredDifficulty) {
            params.difficulty = desiredDifficulty;
          }
          if (allExclude.length > 0) {
            params.exclude_ids = allExclude.join(',');
          }
          console.log('[loadSong] fetch params=', params);
          try {
            const result = await fetchRandomSong(params);
            console.log('[loadSong] got song id=', result.id, 'title=', result.title);
            return result;
          } catch (err: any) {
            if (err?.response?.status === 404) {
              console.log('[loadSong] 404 for', params);
              return null;
            }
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
          console.warn(
            '[loadSong] DUPLICATE detected! song id=', song.id,
            'already played=', playedSongIdsRef.current,
            'retrying with extraExclude'
          );
          extraExclude.push(song.id);
          song = await fetchWith(true, extraExclude);
          if (!song && !userDifficulty) {
            song = await fetchWith(false, extraExclude);
          }
          attempts++;
        }

        if (!song) {
          console.log('[loadSong] no more songs to play');
          if (index === 0) {
            alert('هیچ آهنگی با این فیلترها پیدا نشد');
            setGameState('setup');
          } else {
            if (pauseTimerRef.current) {
              window.clearTimeout(pauseTimerRef.current);
              pauseTimerRef.current = null;
            }
            const audio = audioRef.current;
            if (audio) {
              audio.pause();
              audio.currentTime = 0;
            }
            setGameState('finished');
          }
          return;
        }

        if (playedSongIdsRef.current.includes(song.id)) {
          console.error('[loadSong] STILL duplicate after retries, giving up. song=', song.id);
          setGameState('finished');
          return;
        }

        playedSongIdsRef.current = [...playedSongIdsRef.current, song.id];
        console.log('[loadSong] updated played list=', playedSongIdsRef.current);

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
        console.error('[loadSong] error', e);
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
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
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
    setGameState('playing');
    if (!history.state?.inGame) {
      history.pushState({ inGame: true }, '');
    }
    loadSong(0);
  };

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
    playRange(currentSong.start_point.start_sec, scoreTable[newIndex].play_sec);
  };

  const replayClip = () => {
    if (reveal) return;
    if (!currentSong || !scoreTable[clipIndex]) return;
    playRange(currentSong.start_point.start_sec, scoreTable[clipIndex].play_sec);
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

  const currentWorth = scoreTable[clipIndex]?.score ?? 0;
  const clipLength = scoreTable[clipIndex]?.step_sec ?? 0.1;

  return (
    <div className="app" dir="ltr">
      <audio ref={audioRef} preload="auto" />

      {gameState === 'setup' && (
        <div className="setup-screen">
          <div className="brand-wrap">
            <h1 className="brand">mahmadi</h1>
            <p className="brand-sub fa">اسم آهنگ رو سریع حدس بزن !</p>
          </div>

          <div className="setup-card">
            <div className="pill-row">
              <button
                type="button"
                className="icon-pill"
                title="همه ژانرها"
                onClick={() => setFilters({ ...filters, genre: '' })}
              >
                ⇄
              </button>
              <span
                className={`pill neutral fa ${filters.genre === '' ? 'active' : ''}`}
                onClick={() => setFilters({ ...filters, genre: '' })}
              >
                همه ژانرها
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
                { v: '', label: 'همه' },
                { v: 'easy', label: 'آسان' },
                { v: 'medium', label: 'متوسط' },
                { v: 'hard', label: 'سخت' },
              ].map((d, idx) => (
                <span
                  key={d.v}
                  className={`pill fa ${tierForIndex(idx)} ${filters.difficulty === d.v ? 'active' : ''}`}
                  onClick={() => setFilters({ ...filters, difficulty: d.v })}
                >
                  {d.label}
                </span>
              ))}
            </div>

            <div className="filter-grid">
              <label>
                <span className="fa">از سال (میلادی یا شمسی)</span>
                <input
                  type="number"
                  value={filters.yearFrom}
                  onChange={(e) => setFilters({ ...filters, yearFrom: e.target.value })}
                  placeholder="1980"
                />
              </label>
              <label>
                <span className="fa">تا سال</span>
                <input
                  type="number"
                  value={filters.yearTo}
                  onChange={(e) => setFilters({ ...filters, yearTo: e.target.value })}
                  placeholder="2026"
                />
              </label>
              <label className="span-2">
                <span className="fa">خواننده</span>
                <ArtistSearch
                  value={filters.artist}
                  onChange={(a) => setFilters({ ...filters, artist: a })}
                />
              </label>
            </div>
          </div>

          <button className="neon-btn big fa" onClick={startRun} disabled={scoreTable.length === 0}>
            ▶ شروع
          </button>
        </div>
      )}

      {gameState === 'playing' && currentSong && !reveal && (
        <div className="game-screen">
          <div className="top-hud">
            <button
              type="button"
              className="hud-back"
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
              <span className="hud-pill hud-total">
                {totalScore.toLocaleString('en-US')} pts
              </span>
              <span className="hud-pill hud-worth">
                {currentWorth.toLocaleString('en-US')}
              </span>
            </div>
            <button type="button" className="hud-end" onClick={endRun}>
              End
            </button>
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
                aria-label="Play"
              >
                <svg viewBox="0 0 24 24" className="orb-icon">
                  {isPlaying ? (
                    <>
                      <rect x="6" y="5" width="4" height="14" rx="1" />
                      <rect x="14" y="5" width="4" height="14" rx="1" />
                    </>
                  ) : (
                    <path d="M8 5.5v13l11-6.5-11-6.5z" />
                  )}
                </svg>
              </button>
              <div className="orb-duration">{clipLength}s</div>
            </div>

            {message && (
              <div className="toast toast-wrong fa" key={message}>
                {message}
              </div>
            )}
          </div>

          <div className="bottom-bar">
            <SearchBar onSelect={handleGuess} disabled={!currentSong} />
            <button type="button" className="skip-btn fa" onClick={skipSong}>
              <svg viewBox="0 0 24 24" fill="currentColor" className="skip-icon">
                <path d="M5 5l9 7-9 7V5zm10 0h3v14h-3V5z" />
              </svg>
              رد کردن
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
            <div className="reveal-earned">
              +{reveal.earned.toLocaleString('en-US')}
            </div>
          )}

          <button className="neon-btn big" onClick={goNext}>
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