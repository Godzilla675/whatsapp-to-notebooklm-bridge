import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  downloadMediaMessage,
  WAMessage,
  WASocket,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import QRCode from 'qrcode';
import pino from 'pino';
import EventEmitter from 'events';
import fs from 'fs';
import path from 'path';
import { WhatsAppStatus, WhatsAppGroup } from '../types.js';
import { extractPdfMetadata, isPdfDocument } from './messageParser.js';
import { useSafeAuthState, safeClearAuthDir } from './authState.js';

export interface WhatsAppClientOptions {
  authDir: string;
  downloadsDir: string;
  maxDownloadSizeBytes?: number; // Defaults to 100MB
  downloadTimeoutMs?: number;    // Defaults to 90s
}

const DEFAULT_MAX_DOWNLOAD_SIZE = 100 * 1024 * 1024; // 100 MB
const DEFAULT_DOWNLOAD_TIMEOUT = 90 * 1000;          // 90 seconds
const MIN_GROUP_SYNC_INTERVAL_MS = 5000;            // 5 seconds debounce
const MAX_RECONNECT_DELAY_MS = 30000;               // 30 seconds max backoff

export class WhatsAppClient extends EventEmitter {
  private socket: WASocket | null = null;
  private authDir: string;
  private downloadsDir: string;
  private maxDownloadSizeBytes: number;
  private downloadTimeoutMs: number;

  private isConnecting = false;
  private connectionPromise: Promise<void> | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private retryCount = 0;

  private currentStatus: WhatsAppStatus = { state: 'disconnected' };
  private groupsCache: Map<string, WhatsAppGroup> = new Map();
  private lastGroupSyncTime = 0;
  private activeGroupSyncPromise: Promise<WhatsAppGroup[]> | null = null;

  private logger = pino({ level: 'silent' });

  constructor(options: WhatsAppClientOptions) {
    super();
    this.authDir = options.authDir;
    this.downloadsDir = options.downloadsDir;
    this.maxDownloadSizeBytes = options.maxDownloadSizeBytes || DEFAULT_MAX_DOWNLOAD_SIZE;
    this.downloadTimeoutMs = options.downloadTimeoutMs || DEFAULT_DOWNLOAD_TIMEOUT;

    if (!fs.existsSync(this.authDir)) {
      fs.mkdirSync(this.authDir, { recursive: true });
    }
    if (!fs.existsSync(this.downloadsDir)) {
      fs.mkdirSync(this.downloadsDir, { recursive: true });
    }
  }

  public getStatus(): WhatsAppStatus {
    return { ...this.currentStatus };
  }

  public getGroups(): WhatsAppGroup[] {
    return Array.from(this.groupsCache.values());
  }

  /**
   * Safe cleanup of existing socket, removing all listeners and timers
   */
  private cleanupSocket(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.socket) {
      try {
        if (this.socket.ev && typeof (this.socket.ev as any).removeAllListeners === 'function') {
          (this.socket.ev as any).removeAllListeners();
        }
      } catch {}

      try {
        this.socket.end(undefined);
      } catch {}

      try {
        if (this.socket.ws && typeof (this.socket.ws as any).close === 'function') {
          (this.socket.ws as any).close();
        }
      } catch {}

      this.socket = null;
    }
  }

  /**
   * Schedule exponential backoff reconnect with jitter
   */
  private scheduleReconnect(reason: string, immediate = false): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.currentStatus.state === 'logged_out') {
      return;
    }

    const baseDelay = immediate ? 1000 : Math.min(MAX_RECONNECT_DELAY_MS, 2000 * Math.pow(1.5, Math.min(this.retryCount, 6)));
    const jitter = Math.floor(Math.random() * 1000);
    const delayMs = baseDelay + jitter;

    this.retryCount++;
    console.log(`[WhatsAppClient] Scheduling reconnect (Attempt #${this.retryCount}) in ${(delayMs / 1000).toFixed(1)}s due to: ${reason}`);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect().catch((err) => {
        console.error('[WhatsAppClient] Auto-reconnect failed:', err.message);
      });
    }, delayMs);
  }

  /**
   * Establish WhatsApp Multi-Device Connection with full error recovery
   */
  public async connect(): Promise<void> {
    if (this.currentStatus.state === 'connected' && this.socket) {
      return;
    }

    if (this.isConnecting && this.connectionPromise) {
      return this.connectionPromise;
    }

    this.isConnecting = true;
    this.updateStatus({ state: 'connecting' });

    this.connectionPromise = (async () => {
      try {
        // Clean any dangling socket before creating a new one
        this.cleanupSocket();

        const { state, saveCreds } = await useSafeAuthState(this.authDir);
        const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 3000, 1015901307] as [number, number, number] }));

        this.socket = makeWASocket({
          version,
          auth: state,
          logger: this.logger,
          printQRInTerminal: false,
          browser: ['NotebookLM Bridge', 'Chrome', '1.0.0'],
          syncFullHistory: false,
          generateHighQualityLinkPreview: false,
          markOnlineOnConnect: true,
          connectTimeoutMs: 60000,
          keepAliveIntervalMs: 25000,
          retryRequestDelayMs: 2000,
        });

        this.socket.ev.on('creds.update', async () => {
          try {
            await saveCreds();
          } catch (err) {
            console.error('[WhatsAppClient] Failed to persist credentials update:', err);
          }
        });

        this.socket.ev.on('connection.update', async (update) => {
          const { connection, lastDisconnect, qr } = update;

          if (qr) {
            try {
              const qrDataUrl = await QRCode.toDataURL(qr, { margin: 2, scale: 8 });
              this.updateStatus({
                state: 'qr_ready',
                qrCode: qrDataUrl,
                pairingCode: undefined,
              });
              this.emit('qr', qrDataUrl);
            } catch (err) {
              console.error('[WhatsAppClient] Error generating QR code data URL:', err);
            }
          }

          if (connection === 'close') {
            this.isConnecting = false;

            const error = lastDisconnect?.error as (Boom | Error | any);
            const statusCode = (error as Boom)?.output?.statusCode || error?.statusCode || error?.status;
            const errorMessage = error?.message || 'Connection closed unexpectedly';

            console.warn(`[WhatsAppClient] Connection closed. StatusCode: ${statusCode}, Reason: ${errorMessage}`);

            // Lifecycle Handling
            switch (statusCode) {
              case DisconnectReason.loggedOut:
              case 401:
                console.warn('[WhatsAppClient] Session logged out by WhatsApp user.');
                this.updateStatus({ state: 'logged_out', error: 'Logged out from WhatsApp. Re-linking required.' });
                this.clearAuth();
                this.cleanupSocket();
                break;

              case DisconnectReason.restartRequired:
              case 515:
                console.log('[WhatsAppClient] Baileys server requested immediate restart.');
                this.updateStatus({ state: 'connecting', error: 'Restart required by server' });
                this.scheduleReconnect('Restart Required (515)', true);
                break;

              case DisconnectReason.connectionReplaced:
              case 440:
                console.warn('[WhatsAppClient] Connection replaced by another session. Pausing auto-reconnect to avoid collision.');
                this.updateStatus({ state: 'disconnected', error: 'Connection replaced by another session. Please reconnect manually.' });
                this.cleanupSocket();
                break;

              case DisconnectReason.badSession:
              case 500:
                console.error('[WhatsAppClient] Bad/corrupted session detected. Resetting auth state...');
                this.clearAuth();
                this.updateStatus({ state: 'disconnected', error: 'Corrupted session. Please re-pair device.' });
                this.cleanupSocket();
                break;

              case DisconnectReason.timedOut:
              case DisconnectReason.connectionLost:
              case DisconnectReason.connectionClosed:
              case 408:
              case 428:
              default:
                this.updateStatus({
                  state: 'disconnected',
                  error: errorMessage,
                });
                this.scheduleReconnect(errorMessage);
                break;
            }
          } else if (connection === 'open') {
            this.isConnecting = false;
            this.retryCount = 0; // Reset retry backoff on success

            const user = this.socket?.user;
            const phone = user?.id ? user.id.split(':')[0].replace(/\D/g, '') : undefined;

            this.updateStatus({
              state: 'connected',
              qrCode: undefined,
              pairingCode: undefined,
              error: undefined,
              user: user
                ? {
                    id: user.id,
                    name: user.name || 'WhatsApp User',
                    phone: phone || user.id.split('@')[0],
                  }
                : undefined,
              lastConnected: new Date().toISOString(),
            });

            console.log(`[WhatsAppClient] ✅ Connected to WhatsApp as ${user?.name || user?.id || 'User'}`);

            // Perform initial group sync in background (non-blocking)
            this.syncGroups().catch((err) => {
              console.warn('[WhatsAppClient] Initial group sync warning:', err.message);
            });
          }
        });

        this.socket.ev.on('messages.upsert', async ({ messages, type }) => {
          if (type !== 'notify') return;

          for (const msg of messages) {
            if (!msg.message || msg.key?.fromMe) continue;

            if (isPdfDocument(msg)) {
              this.handleIncomingPdf(msg).catch((err) => {
                console.error('[WhatsAppClient] Error in handleIncomingPdf:', err);
              });
            }
          }
        });

        this.socket.ev.on('groups.update', () => {
          // Debounced background sync on group changes
          this.syncGroups().catch(() => {});
        });

      } catch (error: any) {
        this.isConnecting = false;
        this.updateStatus({
          state: 'disconnected',
          error: error.message || 'Failed to initialize WhatsApp socket',
        });
        throw error;
      } finally {
        this.isConnecting = false;
        this.connectionPromise = null;
      }
    })();

    return this.connectionPromise;
  }

  /**
   * Request an 8-character pairing code with sanitization and validation
   */
  public async requestPairingCode(phoneNumber: string): Promise<string> {
    // 1. Sanitize phone number (remove non-digits and leading international zeros)
    let cleanPhone = (phoneNumber || '').replace(/\D/g, '');
    cleanPhone = cleanPhone.replace(/^00/, '');

    if (!cleanPhone || cleanPhone.length < 7 || cleanPhone.length > 15) {
      throw new Error('Invalid phone number format. Please provide a valid international phone number (e.g., +15551234567).');
    }

    // 2. Ensure socket is ready
    if (!this.socket) {
      await this.connect();
    }

    // Wait up to 10s for socket initialization if needed
    let waitAttempts = 0;
    while (!this.socket && waitAttempts < 20) {
      await new Promise((r) => setTimeout(r, 500));
      waitAttempts++;
    }

    if (!this.socket) {
      throw new Error('WhatsApp connection is not initialized. Please try again.');
    }

    if (this.currentStatus.state === 'connected' && this.socket.authState?.creds?.registered) {
      throw new Error('WhatsApp is already linked and connected.');
    }

    try {
      // 3. Request pairing code with timeout protection
      const pairingCodePromise = this.socket.requestPairingCode(cleanPhone);
      const timeoutPromise = new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('Pairing code request timed out. Please verify your phone number and network.')), 20000)
      );

      let code = await Promise.race([pairingCodePromise, timeoutPromise]);

      // Format code cleanly (e.g. 1234-5678)
      if (code && code.length === 8 && !code.includes('-')) {
        code = `${code.substring(0, 4)}-${code.substring(4)}`;
      }

      this.updateStatus({
        state: 'pairing_code_ready',
        pairingCode: code,
      });

      this.emit('pairing_code', code);
      return code;
    } catch (err: any) {
      this.updateStatus({
        state: 'disconnected',
        error: err.message || 'Failed to generate pairing code',
      });
      throw err;
    }
  }

  /**
   * Sync and cache WhatsApp groups safely without blocking the event loop (supports 100+ groups)
   */
  public async syncGroups(): Promise<WhatsAppGroup[]> {
    if (!this.socket || this.currentStatus.state !== 'connected') {
      return this.getGroups();
    }

    // Debounce rapid sync requests
    const now = Date.now();
    if (now - this.lastGroupSyncTime < MIN_GROUP_SYNC_INTERVAL_MS && this.groupsCache.size > 0) {
      return this.getGroups();
    }

    // If a sync is already underway, coalesce with existing promise
    if (this.activeGroupSyncPromise) {
      return this.activeGroupSyncPromise;
    }

    this.activeGroupSyncPromise = (async () => {
      try {
        this.lastGroupSyncTime = Date.now();
        const groups = await this.socket!.groupFetchAllParticipating();
        const entries = Object.entries(groups || {});

        // Yield to event loop in batches of 40 to prevent freezing the Node process on large group lists
        const BATCH_SIZE = 40;
        const tempCache = new Map<string, WhatsAppGroup>();

        for (let i = 0; i < entries.length; i += BATCH_SIZE) {
          const batch = entries.slice(i, i + BATCH_SIZE);

          for (const [id, metadata] of batch) {
            tempCache.set(id, {
              id,
              name: metadata.subject || 'Unnamed Group',
              description: metadata.desc || undefined,
              participantCount: Array.isArray(metadata.participants) ? metadata.participants.length : 0,
            });
          }

          // Yield if there are remaining entries
          if (i + BATCH_SIZE < entries.length) {
            await new Promise((resolve) => setImmediate(resolve));
          }
        }

        this.groupsCache = tempCache;
        const list = this.getGroups();
        this.emit('groups', list);
        return list;
      } catch (err: any) {
        console.warn('[WhatsAppClient] Could not fetch group list:', err.message);
        return this.getGroups();
      } finally {
        this.activeGroupSyncPromise = null;
      }
    })();

    return this.activeGroupSyncPromise;
  }

  /**
   * Handle incoming PDF media messages with memory protection and timeout guards
   */
  private async handleIncomingPdf(msg: WAMessage): Promise<void> {
    let tempFilePath: string | null = null;

    try {
      const metadata = extractPdfMetadata(msg);
      if (!metadata) return;

      // 1. Guard against memory exhaustion for oversized files (>100MB)
      if (metadata.fileSize > this.maxDownloadSizeBytes) {
        const errorMsg = `PDF "${metadata.fileName}" exceeds maximum supported size (${(metadata.fileSize / (1024 * 1024)).toFixed(1)} MB > ${(this.maxDownloadSizeBytes / (1024 * 1024)).toFixed(1)} MB). Skipping download.`;
        console.warn(`[WhatsAppClient] ${errorMsg}`);
        this.emit('error', new Error(errorMsg));
        return;
      }

      // 2. Download media message with timeout protection
      const downloadPromise = downloadMediaMessage(
        msg,
        'buffer',
        {},
        {
          logger: this.logger,
          reuploadRequest: this.socket?.updateMediaMessage as any,
        }
      );

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Download timed out after ${this.downloadTimeoutMs / 1000}s for ${metadata.fileName}`)), this.downloadTimeoutMs)
      );

      const buffer = (await Promise.race([downloadPromise, timeoutPromise])) as Buffer;

      if (!buffer || buffer.length === 0) {
        throw new Error(`Empty media payload received for ${metadata.fileName}`);
      }

      // 3. Save buffer safely to downloads directory
      const safePrefix = `${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const saveFileName = `${safePrefix}_${metadata.fileName}`;
      const filePath = path.join(this.downloadsDir, saveFileName);
      tempFilePath = filePath;

      await fs.promises.writeFile(filePath, buffer);

      const groupName = this.groupsCache.get(metadata.groupId)?.name || metadata.groupId;

      this.emit('pdf_received', {
        metadata: {
          ...metadata,
          filePath,
          fileSize: buffer.length,
        },
        buffer,
        groupName,
      });
    } catch (err: any) {
      console.error('[WhatsAppClient] Failed to download or save incoming PDF:', err.message);

      // Clean up partial file on failure to avoid disk leak
      if (tempFilePath && fs.existsSync(tempFilePath)) {
        try {
          await fs.promises.unlink(tempFilePath);
        } catch {}
      }

      this.emit('error', err);
    }
  }

  /**
   * Safely disconnect and clear session state
   */
  public async disconnect(): Promise<void> {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.socket) {
      try {
        await this.socket.logout();
      } catch {
        // Socket may already be closed or disconnected
      }
      this.cleanupSocket();
    }

    await this.clearAuth();
    this.updateStatus({
      state: 'disconnected',
      qrCode: undefined,
      pairingCode: undefined,
      user: undefined,
      error: undefined,
    });
  }

  /**
   * Safely purge authentication state directory
   */
  private async clearAuth(): Promise<void> {
    try {
      await safeClearAuthDir(this.authDir);
    } catch (err: any) {
      console.warn('[WhatsAppClient] Error cleaning auth directory:', err.message);
    }
  }

  /**
   * Update internal connection status and emit status change event
   */
  private updateStatus(newStatus: Partial<WhatsAppStatus>): void {
    this.currentStatus = {
      ...this.currentStatus,
      ...newStatus,
    };
    this.emit('status', this.getStatus());
  }
}
