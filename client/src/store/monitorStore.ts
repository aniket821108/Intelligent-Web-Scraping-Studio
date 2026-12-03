import { create } from 'zustand';
import type { JobProgressEvent, TaskUpdateEvent } from '@scraping-studio/shared';

interface MonitorLog {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

interface MonitorState {
  selectedJobId: string | null;
  jobProgress: Record<string, JobProgressEvent>;
  taskUpdates: Record<string, Record<string, TaskUpdateEvent>>;
  logs: MonitorLog[];
  socketConnected: boolean;
  setSelectedJobId: (jobId: string | null) => void;
  setSocketConnected: (connected: boolean) => void;
  upsertJobProgress: (event: JobProgressEvent) => void;
  upsertTaskUpdate: (event: TaskUpdateEvent) => void;
  addLog: (level: MonitorLog['level'], message: string) => void;
  clearLogs: () => void;
}

export const useMonitorStore = create<MonitorState>((set) => ({
  selectedJobId: null,
  jobProgress: {},
  taskUpdates: {},
  logs: [],
  socketConnected: false,
  setSelectedJobId: (jobId) => set({ selectedJobId: jobId }),
  setSocketConnected: (connected) => set({ socketConnected: connected }),
  upsertJobProgress: (event) =>
    set((state) => ({
      jobProgress: {
        ...state.jobProgress,
        [event.jobId]: event,
      },
    })),
  upsertTaskUpdate: (event) =>
    set((state) => ({
      taskUpdates: {
        ...state.taskUpdates,
        [event.jobId]: {
          ...(state.taskUpdates[event.jobId] ?? {}),
          [event.taskId]: event,
        },
      },
    })),
  addLog: (level, message) =>
    set((state) => ({
      logs: [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: new Date().toLocaleTimeString(),
          level,
          message,
        },
        ...state.logs,
      ].slice(0, 120),
    })),
  clearLogs: () => set({ logs: [] }),
}));
