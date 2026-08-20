import { WebSocketServer, WebSocket } from 'ws';
import type { Server, IncomingMessage } from 'http';
import { BridgeController } from '../bridge/bridgeController.js';
import { WhatsAppClient } from '../whatsapp/client.js';
import { QueueWorker } from '../notebooklm/queueWorker.js';
import { UploadRepository } from '../db/uploadRepository.js';
import { AuthRepository } from '../db/authRepository.js';

export interface WebSocketManagerOptions {
  server: Server;
  bridge: BridgeController;
  whatsappClient: WhatsAppClient;
  queueWorker: QueueWorker;
  uploadRepo: UploadRepository;
  authRepo?: AuthRepository;
}

export class WebSocketManager {
  private wss: WebSocketServer;
  private clients: Set<WebSocket> = new Set();
  private bridge: BridgeController;
  private whatsappClient: WhatsAppClient;
  private queueWorker: QueueWorker;
  private uploadRepo: UploadRepository;
  private authRepo?: AuthRepository;

  constructor(options: WebSocketManagerOptions) {
    this.wss = new WebSocketServer({ server: options.server, path: '/ws' });
    this.bridge = options.bridge;
    this.whatsappClient = options.whatsappClient;
    this.queueWorker = options.queueWorker;
    this.uploadRepo = options.uploadRepo;
    this.authRepo = options.authRepo;

    this.init();
  }

  private extractWsToken(req: IncomingMessage): string | null {
    if (!req.url) return null;

    // 1. Query parameter: ?token=<token>
    try {
      const url = new URL(req.url, 'http://localhost');
      const queryToken = url.searchParams.get('token');
      if (queryToken && queryToken.trim()) return queryToken.trim();
    } catch {
      // Ignore URL parse error
    }

    // 2. Cookie: bridge_auth_token=<token>
    const cookies = req.headers.cookie;
    if (cookies) {
      const match = cookies.match(/(?:^|;\s*)bridge_auth_token=([^;]+)/);
      if (match && match[1]) return match[1].trim();
    }

    // 3. Authorization header: Bearer <token>
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7).trim();
    }

    // 4. Custom header: x-auth-token
    const customHeader = req.headers['x-auth-token'];
    if (typeof customHeader === 'string' && customHeader.trim()) {
      return customHeader.trim();
    }

    // 5. Sec-WebSocket-Protocol (often used by browser clients to pass auth tokens)
    const wsProtocols = req.headers['sec-websocket-protocol'];
    if (typeof wsProtocols === 'string' && wsProtocols.trim()) {
      const parts = wsProtocols.split(',').map((p) => p.trim());
      if (parts.length > 0 && parts[0]) return parts[0];
    }

    return null;
  }

  private init(): void {
    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      // Validate authentication if authRepo is enabled
      if (this.authRepo) {
        const token = this.extractWsToken(req);
        if (!token || !this.authRepo.validateToken(token)) {
          ws.close(4001, 'Unauthorized: Invalid device authentication token');
          return;
        }
      }

      this.clients.add(ws);

      // Send initial state snapshot upon connection
      const initialPayload = {
        type: 'initial_state',
        whatsapp: this.whatsappClient.getStatus(),
        stats: this.uploadRepo.getStats(),
      };
      ws.send(JSON.stringify(initialPayload));

      ws.on('close', () => {
        this.clients.delete(ws);
      });

      ws.on('error', (err) => {
        console.error('WebSocket client error:', err);
        this.clients.delete(ws);
      });
    });

    // Subscribe to WhatsApp events
    this.whatsappClient.on('status', (status) => {
      this.broadcast({ type: 'whatsapp_status', data: status });
    });

    this.whatsappClient.on('qr', (qrCode) => {
      this.broadcast({ type: 'whatsapp_qr', data: qrCode });
    });

    this.whatsappClient.on('pairing_code', (code) => {
      this.broadcast({ type: 'whatsapp_pairing_code', data: code });
    });

    this.whatsappClient.on('groups', (groups) => {
      this.broadcast({ type: 'whatsapp_groups', data: groups });
    });

    // Subscribe to Bridge events
    this.bridge.on('upload_queued', (record) => {
      this.broadcast({
        type: 'upload_queued',
        data: record,
        stats: this.uploadRepo.getStats(),
      });
    });

    this.bridge.on('upload_completed', (record) => {
      this.broadcast({
        type: 'upload_completed',
        data: record,
        stats: this.uploadRepo.getStats(),
      });
    });

    this.bridge.on('upload_failed', (record) => {
      this.broadcast({
        type: 'upload_failed',
        data: record,
        stats: this.uploadRepo.getStats(),
      });
    });
  }

  public broadcast(payload: Record<string, unknown>): void {
    const message = JSON.stringify(payload);
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  }

  public close(): void {
    this.wss.close();
  }
}
