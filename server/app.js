import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import authRoutes from './routes/authRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import projectRoutes from './routes/projectRoutes.js';
import agentRoutes from './routes/agentRoutes.js';
import assessmentRoutes from './routes/assessmentRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import facultyRoutes from './routes/facultyRoutes.js';
import mongoose from 'mongoose';
import { describeConnection } from './config/db.js';
import { originGuard } from './middleware/originGuard.js';
import { apiLimiter } from './middleware/rateLimiters.js';

export function createApp() {
  const app = express();
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

  app.use(helmet());
  app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true }));
  app.use(originGuard);
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({ ok: connected, database: { connected, name: describeConnection().database } });
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/projects', projectRoutes);
  app.use('/api/agents', agentRoutes);
  app.use('/api/assessments', assessmentRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/faculty', facultyRoutes);

  app.use((_req, res) => res.status(404).json({ message: 'Not found.' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.expose) return res.status(err.status).json({ message: err.message, code: err.code });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'The request body is not valid JSON.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ message: 'The request is too large.' });
    console.error('Unhandled error:', err.message); // never log bodies, cookies or secrets
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  });

  return app;
}
