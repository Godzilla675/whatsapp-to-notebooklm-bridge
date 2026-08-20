import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { MappingRepository } from '../db/mappingRepository.js';
import { UploadRepository } from '../db/uploadRepository.js';
import { SettingsRepository } from '../db/settingsRepository.js';
import { LogRepository } from '../db/logRepository.js';
import { AuthRepository } from '../db/authRepository.js';
import { WhatsAppClient } from '../whatsapp/client.js';
import { QueueWorker } from '../notebooklm/queueWorker.js';
import { NotebookLmUploader } from '../notebooklm/uploader.js';
import { BridgeController } from '../bridge/bridgeController.js';

import { createAuthMiddleware } from './middleware/authMiddleware.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createStatusRoutes } from './routes/statusRoutes.js';
import { createWhatsAppRoutes } from './routes/whatsappRoutes.js';
import { createMappingRoutes } from './routes/mappingRoutes.js';
import { createUploadRoutes } from './routes/uploadRoutes.js';
import { createSettingsRoutes } from './routes/settingsRoutes.js';
import { createLogRoutes } from './routes/logRoutes.js';

export interface AppDependencies {
  mappingRepo: MappingRepository;
  uploadRepo: UploadRepository;
  settingsRepo: SettingsRepository;
  logRepo: LogRepository;
  authRepo?: AuthRepository;
  whatsappClient: WhatsAppClient;
  queueWorker: QueueWorker;
  uploader: NotebookLmUploader;
  bridge: BridgeController;
  downloadsDir?: string;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Standard Security Headers for XSS / framing protection
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    next();
  });

  // Initialize AuthRepository if provided
  const authRepo = deps.authRepo;

  // Protect API routes with AuthMiddleware (whitelisting /api/auth/login and /api/auth/check)
  if (authRepo) {
    app.use(createAuthMiddleware(authRepo));
    app.use('/api/auth', createAuthRoutes({ authRepo }));
  }

  // Mount API routes
  app.use('/api/status', createStatusRoutes(deps));
  app.use('/api/whatsapp', createWhatsAppRoutes(deps));
  app.use('/api/mappings', createMappingRoutes(deps));
  app.use('/api/uploads', createUploadRoutes(deps));
  app.use('/api/settings', createSettingsRoutes(deps));
  app.use('/api/logs', createLogRoutes(deps));

  // Serve static client assets if built
  const clientDistPath = path.resolve(process.cwd(), 'dist/client');
  if (fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        return next();
      }
      res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  // Error handling middleware
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: err.message || 'Internal Server Error' });
  });

  return app;
}
