import { useEffect, useRef, useState, useCallback } from 'react';
import { WhatsAppStatus } from '../../../src/types.js';
import { getAuthToken } from '../api/client.js';

export interface UseWebSocketReturn {
  isConnected: boolean;
  waStatus: WhatsAppStatus;
  qrCode?: string;
  pairingCode?: string;
  stats: {
    queuedCount: number;
    uploadingCount: number;
    completedCount: number;
    failedCount: number;
    totalProcessed: number;
  };
  lastEvent: { type: string; data: unknown; timestamp: number } | null;
}

export function useWebSocket(onEvent?: (type: string, data: unknown) => void): UseWebSocketReturn {
  const [isConnected, setIsConnected] = useState(false);
  const [waStatus, setWaStatus] = useState<WhatsAppStatus>({ state: 'disconnected' });
  const [qrCode, setQrCode] = useState<string | undefined>();
  const [pairingCode, setPairingCode] = useState<string | undefined>();
  const [stats, setStats] = useState({
    queuedCount: 0,
    uploadingCount: 0,
    completedCount: 0,
    failedCount: 0,
    totalProcessed: 0,
  });
  const [lastEvent, setLastEvent] = useState<{ type: string; data: unknown; timestamp: number } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;

  const connect = useCallback(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const token = getAuthToken();
    const query = token ? `?token=${encodeURIComponent(token)}` : '';
    const wsUrl = `${protocol}//${host}/ws${query}`;

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setIsConnected(true);
      };

      ws.onclose = (event) => {
        setIsConnected(false);
        if (event.code === 4001) {
          // Token expired or invalid
          console.warn('WebSocket unauthorized. Re-authentication required.');
          return;
        }
        // Attempt reconnect after 3 seconds
        setTimeout(connect, 3000);
      };

      ws.onerror = (err) => {
        console.error('WebSocket connection error:', err);
      };

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          const { type, data, stats: newStats, whatsapp } = payload;

          setLastEvent({ type, data, timestamp: Date.now() });
          if (callbackRef.current) {
            callbackRef.current(type, data);
          }

          if (type === 'initial_state') {
            if (whatsapp) setWaStatus(whatsapp);
            if (whatsapp?.qrCode) setQrCode(whatsapp.qrCode);
            if (whatsapp?.pairingCode) setPairingCode(whatsapp.pairingCode);
            if (payload.stats) setStats(payload.stats);
          } else if (type === 'whatsapp_status') {
            setWaStatus(data);
            if (data.qrCode) setQrCode(data.qrCode);
            if (data.pairingCode) setPairingCode(data.pairingCode);
          } else if (type === 'whatsapp_qr') {
            setQrCode(data);
          } else if (type === 'whatsapp_pairing_code') {
            setPairingCode(data);
          }

          if (newStats) {
            setStats(newStats);
          }
        } catch (err) {
          console.error('Error parsing WebSocket message:', err);
        }
      };
    } catch (err) {
      console.error('Failed to create WebSocket:', err);
      setTimeout(connect, 3000);
    }
  }, []);

  useEffect(() => {
    connect();
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [connect]);

  return {
    isConnected,
    waStatus,
    qrCode,
    pairingCode,
    stats,
    lastEvent,
  };
}
