import { useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import type { JobProgressEvent, TaskUpdateEvent } from '@scraping-studio/shared';
import { SOCKET_BASE_URL } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useMonitorStore } from '@/store/monitorStore';

let sharedSocket: Socket | null = null;

export function useSocketMonitor(selectedJobId?: string | null) {
  const token = useAuthStore((s) => s.token);
  const queryClient = useQueryClient();
  const {
    setSocketConnected,
    upsertJobProgress,
    upsertTaskUpdate,
    addLog,
  } = useMonitorStore();

  useEffect(() => {
    if (!token) return;

    if (!sharedSocket) {
      sharedSocket = io(SOCKET_BASE_URL, {
        auth: { token },
        transports: ['websocket', 'polling'],
      });
    }

    const socket = sharedSocket;

    const onConnect = () => {
      setSocketConnected(true);
      addLog('info', 'Connected to Scraping Studio live telemetry stream');
      if (selectedJobId) {
        socket.emit('job:subscribe', selectedJobId);
      }
    };

    const onDisconnect = () => {
      setSocketConnected(false);
    };

    const onJobProgress = (event: JobProgressEvent) => {
      upsertJobProgress(event);
      if (event.status === 'completed' || event.status === 'failed' || event.status === 'cancelled') {
        queryClient.invalidateQueries({ queryKey: ['jobs'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      }
    };

    const onTaskUpdate = (event: TaskUpdateEvent) => {
      upsertTaskUpdate(event);
      const level =
        event.status === 'FAILED' || event.status === 'BLOCKED'
          ? 'error'
          : event.status === 'COMPLETED'
            ? 'info'
            : 'warn';
      addLog(
        level,
        `[${event.status}] ${event.url}${event.errorMessage ? ` — ${event.errorMessage}` : ''}`,
      );
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('job:progress', onJobProgress);
    socket.on('task:update', onTaskUpdate);

    if (socket.connected) {
      setSocketConnected(true);
      if (selectedJobId) socket.emit('job:subscribe', selectedJobId);
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('job:progress', onJobProgress);
      socket.off('task:update', onTaskUpdate);
    };
  }, [token, selectedJobId, setSocketConnected, upsertJobProgress, upsertTaskUpdate, addLog, queryClient]);

  useEffect(() => {
    if (sharedSocket && sharedSocket.connected && selectedJobId) {
      sharedSocket.emit('job:subscribe', selectedJobId);
      return () => {
        sharedSocket?.emit('job:unsubscribe', selectedJobId);
      };
    }
  }, [selectedJobId]);
}
