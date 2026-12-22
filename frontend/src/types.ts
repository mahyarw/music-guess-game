export interface StartPoint {
  id: number;
  start_sec: number;
  difficulty: string;
  label: string | null;
}

export interface Song {
  id: number;
  title: string;
  artist: string;
  year: number | null;
  genre: string | null;
  file_path: string;
  duration_sec: number | null;
  start_point: StartPoint;
}

export interface ScoreStep {
  step_sec: number;
  play_sec: number;
  score: number;
}

export interface SearchResult {
  id: number;
  title: string;
  artist: string;
  year: number | null;
}

export interface ArtistResult {
  artist: string;
  song_id: number;
  song_count: number;
}

export interface SongResult {
  songId: number;
  title: string;
  artist: string;
  year: number | null;
  correct: boolean;
  skipped: boolean;
  earned: number;
  clipLength: number;
}