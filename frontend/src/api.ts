import axios from 'axios';
import type { Song, ScoreStep, SearchResult, ArtistResult } from './types';

const api = axios.create({ baseURL: '/api/game' });

export async function fetchScoreTable(): Promise<ScoreStep[]> {
  const { data } = await api.get<ScoreStep[]>('/score-table');
  return data;
}

export async function fetchRandomSong(
  params: Record<string, string | number | undefined>
): Promise<Song> {
  const { data } = await api.get<Song>('/random-song', {
    params: { ...params, _t: Date.now() },
  });
  return data;
}

export async function searchSongs(q: string): Promise<SearchResult[]> {
  const { data } = await api.get<SearchResult[]>('/search-songs', { params: { q } });
  return data;
}

export async function searchArtists(q: string): Promise<ArtistResult[]> {
  const { data } = await api.get<ArtistResult[]>('/search-artists', { params: { q } });
  return data;
}

export async function fetchGenres(): Promise<string[]> {
  const { data } = await api.get<string[]>('/genres');
  return data;
}