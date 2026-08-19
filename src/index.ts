import http from 'http';
import { config } from './config.js';
import { DatabaseManager } from './db/database.js';
import { MappingRepository } from './db/mappingRepository.js';
import { UploadRepository } from './db/uploadRepository.js';
import { SettingsRepository } from './db/settingsRepository.js';
import { LogRepository } from './db/logRepository.js';
import { AuthRepository } from './db/authRepository.js';
import { WhatsAppClient } from './whatsapp/client.js';
import { NotebookLmUploader } from './notebooklm/uploader.js';
import { QueueWorker } from './notebooklm/queueWorker.js';
import { BridgeController } from './bridge/bridgeController.js';
import { TunnelManager } from './tunnel/tunnelManager.js';
import { createApp } from './server/app.js';
import { WebSocketManager } from './server/ws.js';

async function bootstrap() {
  console.log('----------------------------------------------------');
  console.log('🚀 Starting WhatsApp to NotebookLM PDF Bridge...');
  console.log(`📂 Data directory: ${config.DATA_DIR}`);
  console.log(`🌐 Server binding: ${config.HOST}:${config.PORT}`);
  console.log('----------------------------------------------------');

  // 1. Initialize SQLite Database & Repositories
  const dbManager = new DatabaseManager(config.DB_PATH);
  const db = dbManager.init();
  const mappingRepo = new MappingRepository(db);
  const uploadRepo = new UploadRepository(db);
  const settingsRepo = new SettingsRepository(db);
  const logRepo = new LogRepository(db);
  const authRepo = new AuthRepository(db, config.APP_PASSWORD);

  // Sync initial env cookies into settings if set in .env
  if (config.GOOGLE_COOKIES && !settingsRepo.get('google_cookies')) {
    settingsRepo.set('google_cookies', config.GOOGLE_COOKIES);
  }
  if (config.WEBHOOK_URL && !settingsRepo.get('webhook_url')) {
    settingsRepo.set('webhook_url', config.WEBHOOK_URL);
  }
  if (config.APP_PASSWORD && !settingsRepo.get('app_password')) {
    settingsRepo.set('app_password', config.APP_PASSWORD);
  }

  // 2. Initialize NotebookLM Uploader & Session
  const uploader = new NotebookLmUploader({
    storageStatePath: config.STORAGE_STATE_PATH,
    headless: config.PLAYWRIGHT_HEADLESS,
  });

  const storedCookies = settingsRepo.get('google_cookies');
  if (storedCookies) {
    uploader.getSessionManager().saveCookiesAsStorageState(storedCookies);
  }

  // 3. Initialize Queue Worker
  const queueWorker = new QueueWorker({
    uploadRepo,
    settingsRepo,
    uploader,
    maxRetries: config.UPLOAD_RETRY_ATTEMPTS,
    concurrency: config.MAX_CONCURRENT_UPLOADS,
  });

  // 4. Initialize WhatsApp Multi-Device Client
  const whatsappClient = new WhatsAppClient({
    authDir: config.AUTH_DIR,
    downloadsDir: config.DOWNLOADS_DIR,
  });

  // 5. Initialize Bridge Controller
  const bridge = new BridgeController({
    mappingRepo,
    uploadRepo,
    settingsRepo,
    logRepo,
    whatsappClient,
    queueWorker,
  });

  // 6. Initialize Cloudflare Remote Tunnel Manager
  const tunnelManager = new TunnelManager({
    settingsRepo,
    logRepo,
    port: config.PORT,
    tunnelToken: config.CLOUDFLARE_TUNNEL_TOKEN,
  });

  // 7. Create Express Web App & HTTP Server
  const app = createApp({
    mappingRepo,
    uploadRepo,
    settingsRepo,
    logRepo,
    authRepo,
    whatsappClient,
    queueWorker,
    uploader,
    bridge,
    downloadsDir: config.DOWNLOADS_DIR,
  });

  const server = http.createServer(app);

  // 8. Initialize WebSocket Server with Auth Check
  const wsManager = new WebSocketManager({
    server,
    bridge,
    whatsappClient,
    queueWorker,
    uploadRepo,
    authRepo,
  });

  // 9. Start Background Services
  queueWorker.start();
  logRepo.log('info', 'system', 'Bridge daemon started successfully');

  // Start WhatsApp connection asynchronously (non-blocking)
  whatsappClient.connect().catch((err) => {
    console.error('Initial WhatsApp connection attempt error:', err.message);
  });

  // Start Cloudflare Tunnel if enabled or token present
  if (config.ENABLE_TUNNEL || config.CLOUDFLARE_TUNNEL_TOKEN) {
    tunnelManager.start().then((url) => {
      if (url) {
        console.log(`🌐 Public Tunnel URL: ${url}`);
      }
    });
  }

  // Setup periodic file cleanup interval (every 24h)
  setInterval(() => {
    const purgeDays = Number(settingsRepo.get('auto_purge_days', String(config.AUTO_PURGE_DAYS)));
    const purgedCount = bridge.cleanupOldFiles(purgeDays, config.DOWNLOADS_DIR);
    if (purgedCount > 0) {
      logRepo.log('info', 'system', `Cleaned up ${purgedCount} expired PDF files from cache`);
    }
  }, 24 * 60 * 60 * 1000);

  // 10. Listen on configured port
  server.listen(config.PORT, config.HOST, () => {
    console.log(`✅ Web UI & API active at http://${config.HOST === '0.0.0.0' ? 'localhost' : config.HOST}:${config.PORT}`);
    console.log(`🔒 Device Protection Active: Passcode is ${config.APP_PASSWORD}`);
    console.log('👉 Open your browser to link WhatsApp and configure Group <-> Notebook mappings.');
  });

  // Graceful shutdown handling
  const shutdown = async (signal: string) => {
    console.log(`\n🛑 Received ${signal}, shutting down gracefully...`);
    tunnelManager.stop();
    queueWorker.stop();
    wsManager.close();
    bridge.destroy();
    await whatsappClient.disconnect().catch(() => {});
    dbManager.close();
    server.close(() => {
      console.log('👋 Process terminated cleanly.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('❌ Fatal error during bootstrap:', err);
  process.exit(1);
});
