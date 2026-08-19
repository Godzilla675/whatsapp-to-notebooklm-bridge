import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  downloadMediaMessage,
  WAMessage,
  WASocket,
  GroupMetadata,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import QRCode from 'qrcode';
import pino from 'pino';
import EventEmitter from 'events';
import fs from 'fs';
import path from 'path';
import { WhatsAppStatus, WhatsAppGroup } from '../types.js';
import { extractPdfMetadata, isPdfDocument } from './messageParser.js';

export interface WhatsAppClientOptions {
  authDir: string;
  downloadsDir: string;
}

export class WhatsAppClient extends EventEmitter {
  private socket: WASocket | null = null;
  private authDir: string;
  private downloadsDir: string;
  private isConnecting = false;
  private currentStatus: WhatsAppStatus = { state: 'disconnected' };
  private groupsCache: Map<string, WhatsAppGroup> = new Map();
  private logger = pino({ level: 'silent' }); // Silent baileys internal logger

  constructor(options: WhatsAppClientOptions) {
    super();
    this.authDir = options.authDir;
    this.downloadsDir = options.downloadsDir;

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

  public async connect(): Promise<void> {
    if (this.isConnecting || this.currentStatus.state === 'connected') {
      return;
    }

    this.isConnecting = true;
    this.updateStatus({ state: 'connecting' });

    try {
      const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
      const { version } = await fetchLatestBaileysVersion();

      this.socket = makeWASocket({
        version,
        auth: state,
        logger: this.logger,
        printQRInTerminal: false,
        browser: ['NotebookLM Bridge', 'Chrome', '1.0.0'],
        syncFullHistory: false,
        generateHighQualityLinkPreview: false,
      });

      this.socket.ev.on('creds.update', saveCreds);

      this.socket.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          try {
            const qrDataUrl = await QRCode.toDataURL(qr, { margin: 2, scale: 8 });
            this.updateStatus({
              state: 'qr_ready',
              qrCode: qrDataUrl,
            });
            this.emit('qr', qrDataUrl);
          } catch (err) {
            console.error('Error generating QR code data URL:', err);
          }
        }

        if (connection === 'close') {
          this.isConnecting = false;
          const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;
          const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

          if (statusCode === DisconnectReason.loggedOut) {
            this.updateStatus({ state: 'logged_out', error: 'Logged out from WhatsApp' });
            this.clearAuth();
          } else {
            this.updateStatus({
              state: 'disconnected',
              error: (lastDisconnect?.error as Error)?.message || 'Connection closed',
            });
            if (shouldReconnect) {
              setTimeout(() => this.connect(), 5000);
            }
          }
        } else if (connection === 'open') {
          this.isConnecting = false;
          const user = this.socket?.user;
          this.updateStatus({
            state: 'connected',
            qrCode: undefined,
            pairingCode: undefined,
            user: user
              ? {
                  id: user.id,
                  name: user.name || 'WhatsApp User',
                  phone: user.id.split(':')[0] || user.id.split('@')[0],
                }
              : undefined,
            lastConnected: new Date().toISOString(),
          });

          await this.syncGroups();
        }
      });

      this.socket.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;

        for (const msg of messages) {
          if (!msg.message || msg.key.fromMe) continue;

          if (isPdfDocument(msg)) {
            await this.handleIncomingPdf(msg);
          }
        }
      });

      this.socket.ev.on('groups.update', async () => {
        await this.syncGroups();
      });
    } catch (error) {
      this.isConnecting = false;
      this.updateStatus({
        state: 'disconnected',
        error: (error as Error).message,
      });
      throw error;
    }
  }

  public async requestPairingCode(phoneNumber: string): Promise<string> {
    if (!this.socket) {
      await this.connect();
    }

    const cleanPhone = phoneNumber.replace(/[^0-9]/g, '');
    if (!cleanPhone) {
      throw new Error('Invalid phone number format');
    }

    try {
      const code = await this.socket!.requestPairingCode(cleanPhone);
      this.updateStatus({
        state: 'pairing_code_ready',
        pairingCode: code,
      });
      this.emit('pairing_code', code);
      return code;
    } catch (err) {
      this.updateStatus({
        state: 'disconnected',
        error: (err as Error).message,
      });
      throw err;
    }
  }

  public async syncGroups(): Promise<WhatsAppGroup[]> {
    if (!this.socket) return [];

    try {
      const groups = await this.socket.groupFetchAllParticipating();
      this.groupsCache.clear();

      for (const [id, metadata] of Object.entries(groups)) {
        const group: WhatsAppGroup = {
          id,
          name: metadata.subject || 'Unnamed Group',
          description: metadata.desc || undefined,
          participantCount: metadata.participants?.length || 0,
        };
        this.groupsCache.set(id, group);
      }

      const list = this.getGroups();
      this.emit('groups', list);
      return list;
    } catch (err) {
      console.error('Error syncing WhatsApp groups:', err);
      return this.getGroups();
    }
  }

  private async handleIncomingPdf(msg: WAMessage): Promise<void> {
    try {
      const metadata = extractPdfMetadata(msg);
      if (!metadata) return;

      const buffer = await downloadMediaMessage(
        msg,
        'buffer',
        {},
        {
          logger: this.logger,
          reuploadRequest: this.socket!.updateMediaMessage,
        }
      );

      const groupName = this.groupsCache.get(metadata.groupId)?.name || metadata.groupId;
      const saveFileName = `${Date.now()}_${metadata.fileName}`;
      const filePath = path.join(this.downloadsDir, saveFileName);

      await fs.promises.writeFile(filePath, buffer as Buffer);

      this.emit('pdf_received', {
        metadata: {
          ...metadata,
          filePath,
        },
        buffer: buffer as Buffer,
        groupName,
      });
    } catch (err) {
      console.error('Failed to download incoming WhatsApp PDF:', err);
      this.emit('error', err);
    }
  }

  public async disconnect(): Promise<void> {
    if (this.socket) {
      try {
        await this.socket.logout();
      } catch {
        // Socket may already be closed
      }
      this.socket.end(undefined);
      this.socket = null;
    }
    this.clearAuth();
    this.updateStatus({ state: 'disconnected' });
  }

  private clearAuth(): void {
    if (fs.existsSync(this.authDir)) {
      try {
        fs.rmSync(this.authDir, { recursive: true, force: true });
      } catch (err) {
        console.error('Failed to clean auth directory:', err);
      }
    }
  }

  private updateStatus(newStatus: Partial<WhatsAppStatus>): void {
    this.currentStatus = {
      ...this.currentStatus,
      ...newStatus,
    };
    this.emit('status', this.getStatus());
  }
}
