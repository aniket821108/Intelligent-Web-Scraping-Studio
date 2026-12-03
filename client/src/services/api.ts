import axios from 'axios';

const rawApiUrl =
  (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';

export const API_BASE_URL = rawApiUrl ? `${rawApiUrl}/api` : '/api';
export const SOCKET_BASE_URL = rawApiUrl || undefined;

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('scraping_studio_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !String(error.config?.url).includes('/auth/')) {
      localStorage.removeItem('scraping_studio_token');
      localStorage.removeItem('scraping_studio_user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  },
);

export function getApiErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: { message?: string }; message?: string } | undefined;
    return data?.error?.message || data?.message || err.message;
  }
  if (err instanceof Error) return err.message;
  return 'Unexpected error occurred';
}
