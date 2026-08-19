import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import { BridgeController } from '../bridge/bridgeController.js';
import { WhatsAppClient } from '../whatsapp/client.js';
import { QueueWorker } from '../notebooklm/queueWorker.js';
import { UploadRepository } from '../db/uploadRepository.js';

export interface WebSocketManagerOptions {
  server: Server;
  bridge: BridgeController;
  whatsappClient: WhatsAppClient;
  queueWorker: QueueWorker;
  uploadRepo: UploadRepository;
}

export class WebSocketManager {
  private wss: WebSocketServer;
  private clients: Set<WebSocket> = new Set();
  private bridge: BridgeController;
  private whatsappClient: WhatsAppClient;
  private queueWorker: QueueWorker;
  private uploadRepo: UploadRepository;

  constructor(options: WebSocketManagerOptions) {
    this.wss = new WebSocketServer({ server: options.server, path: '/ws' });
    this.bridge = options.bridge;
    this.whatsappClient = options.whatsappClient;
    this.queueWorker = options.queueWorker;
    this.uploadRepo = options.uploadRepo;

    this.init();
  }

  private init(): void {
    this.wss.on('connection', (ws: WebSocket) => {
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
