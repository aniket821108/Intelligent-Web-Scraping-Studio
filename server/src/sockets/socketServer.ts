import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { JobProgressEvent, TaskUpdateEvent } from '@scraping-studio/shared';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { verifyJwtToken } from '../middleware/auth';

let io: SocketIOServer | null = null;

export function initSocketServer(httpServer: http.Server): SocketIOServer {
  const allowedOrigins = env.CLIENT_URL.split(',').map((o) => o.trim()).filter(Boolean);
  if (process.env.RENDER_EXTERNAL_URL) {
    allowedOrigins.push(process.env.RENDER_EXTERNAL_URL.trim());
  }
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (
          !origin ||
          allowedOrigins.includes(origin) ||
          (env.NODE_ENV === 'development' && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
        ) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed by Socket CORS'));
        }
      },
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token =
      (socket.handshake.auth?.token as string | undefined) ||
      socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) {
      return next(new Error('Authentication required for WebSocket connection'));
    }
    try {
      const user = verifyJwtToken(token);
      socket.data.user = user;
      next();
    } catch {
      next(new Error('Invalid session token'));
    }
  });

  io.on('connection', (socket) => {
    logger.debug('Socket.IO client connected', {
      socketId: socket.id,
      userId: socket.data.user?.id,
    });

    socket.on('job:subscribe', (jobId: string) => {
      if (typeof jobId === 'string' && jobId.trim()) {
        socket.join(`job:${jobId}`);
      }
    });

    socket.on('job:unsubscribe', (jobId: string) => {
      if (typeof jobId === 'string' && jobId.trim()) {
        socket.leave(`job:${jobId}`);
      }
    });
  });

  return io;
}

export function getSocketServer(): SocketIOServer | null {
  return io;
}

export function emitJobProgress(event: JobProgressEvent): void {
  if (!io) return;
  io.to(`job:${event.jobId}`).emit('job:progress', event);
  io.emit('jobs:summary', event);
}

export function emitTaskUpdate(event: TaskUpdateEvent): void {
  if (!io) return;
  io.to(`job:${event.jobId}`).emit('task:update', event);
}
