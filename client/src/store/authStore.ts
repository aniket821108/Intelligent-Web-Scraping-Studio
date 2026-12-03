import { create } from 'zustand';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'operator';
}

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  activeProjectId: string | null;
  setSession: (token: string, user: AuthUser) => void;
  setActiveProjectId: (projectId: string | null) => void;
  logout: () => void;
}

function loadStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem('scraping_studio_user');
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  token: localStorage.getItem('scraping_studio_token'),
  user: loadStoredUser(),
  activeProjectId: localStorage.getItem('scraping_studio_active_project'),
  setSession: (token, user) => {
    localStorage.setItem('scraping_studio_token', token);
    localStorage.setItem('scraping_studio_user', JSON.stringify(user));
    set({ token, user });
  },
  setActiveProjectId: (projectId) => {
    if (projectId) {
      localStorage.setItem('scraping_studio_active_project', projectId);
    } else {
      localStorage.removeItem('scraping_studio_active_project');
    }
    set({ activeProjectId: projectId });
  },
  logout: () => {
    localStorage.removeItem('scraping_studio_token');
    localStorage.removeItem('scraping_studio_user');
    set({ token: null, user: null });
  },
}));
