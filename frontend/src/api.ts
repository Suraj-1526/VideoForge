import axios from "axios";

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';

export type Voice = {id: string; label: string; accent: string};
export type Step = {id: string; label: string};
export type Options = {voices: Voice[]; defaultVoice: string; steps: Step[]};

export type Video = {
  id: string;
  url: string;
  voice: string;
  status: 'queued' | 'working' | 'done' | 'error';
  step: string | null;
  detail: string;
  title: string;
  script: string[];
  warnings: string[];
  error: string | null;
  createdAt: string;
  finishedAt?: string;
  expiresAt?: string;
  videoUrl: string | null;
  thumbUrl: string | null;
  downloadUrl: string | null;
};

const api = axios.create({baseURL: API_URL});

export const fullUrl = (path: string | null) => path ? API_URL + path : '';

export function errorMessage(e: unknown) {
  if (axios.isAxiosError(e)) {
    if (e.response?.data?.error) return String(e.response.data.error);
    if (!e.response) return 'Cannot reach the server. Is the backend running?';
  }
  return 'Something went wrong, please try again.';
}

export const getOptions = () => api.get<Options>('/api/options').then(r => r.data);
export const getVideo = (id: string) => api.get<Video>(`/api/videos/${id}`).then(r => r.data);
export const createVideo = (url: string, voice: string) =>
  api.post<Video>('/api/videos', {url, voice}).then(r => r.data);
export const deleteVideo = (id: string) => api.delete(`/api/videos/${id}`);
