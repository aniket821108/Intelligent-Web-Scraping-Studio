import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { getDatabaseHealth } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
import { getRedisHealth } from './config/redis';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { sanitizeMiddleware } from './middleware/sanitize';
import aiRoutes from './routes/aiRoutes';
import analyzerRoutes from './routes/analyzerRoutes';
import authRoutes from './routes/authRoutes';
import dashboardRoutes from './routes/dashboardRoutes';
import exportRoutes from './routes/exportRoutes';
import jobRoutes from './routes/jobRoutes';
import projectRoutes from './routes/projectRoutes';
import recordRoutes from './routes/recordRoutes';
import settingsRoutes from './routes/settingsRoutes';
import urlRoutes from './routes/urlRoutes';
import websiteRoutes from './routes/websiteRoutes';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  const allowedOrigins = env.CLIENT_URL.split(',').map((o) => o.trim());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (
          !origin ||
          allowedOrigins.includes(origin) ||
          (env.NODE_ENV === 'development' && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
        ) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed by CORS'));
        }
      },
      credentials: true,
    }),
  );

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === 'test' ? 10000 : 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests, please try again shortly.',
      },
    },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === 'test' ? 1000 : 40,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth', authLimiter);

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(sanitizeMiddleware);

  app.use((req, _res, next) => {
    if (req.path !== '/api/health') {
      logger.debug('HTTP request', { method: req.method, path: req.path });
    }
    next();
  });

  app.get('/api/health', async (_req, res) => {
    const db = getDatabaseHealth();
    const redis = await getRedisHealth();
    res.json({
      status: db.connected ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      services: {
        mongodb: db,
        redis,
      },
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/projects', projectRoutes);
  app.use('/api/websites', websiteRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/analyzer', analyzerRoutes);
  app.use('/api/urls', urlRoutes);
  app.use('/api/jobs', jobRoutes);
  app.use('/api/records', recordRoutes);
  app.use('/api/exports', exportRoutes);
  app.use('/api/ai', aiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
