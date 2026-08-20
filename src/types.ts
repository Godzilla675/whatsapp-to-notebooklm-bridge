export type WhatsAppConnectionState = 
  | 'disconnected'
  | 'connecting'
  | 'qr_ready'
  | 'pairing_code_ready'
  | 'connected'
  | 'logged_out';

export interface WhatsAppStatus {
  state: WhatsAppConnectionState;
  qrCode?: string; // Data URL or raw string
  pairingCode?: string;
  user?: {
    id: string;
    name?: string;
    phone?: string;
  };
  lastConnected?: string;
  error?: string;
}

export interface WhatsAppGroup {
  id: string; // JID e.g. "123456@g.us"
  name: string;
  description?: string;
  participantCount?: number;
  unreadCount?: number;
}

export interface GroupMapping {
  id: number;
  whatsapp_group_id: string;
  whatsapp_group_name: string;
  notebook_id: string;
  notebook_name: string;
  is_active: number; // 0 or 1
  auto_upload: number; // 0 or 1
  filename_filter?: string | null;
  created_at: string;
  updated_at: string;
}

export type UploadStatus = 'queued' | 'uploading' | 'completed' | 'failed';

export interface UploadRecord {
  id: number;
  file_name: string;
  file_hash: string;
  file_size: number;
  source_group_id: string;
  source_group_name: string;
  sender_name?: string;
  target_notebook_id: string;
  status: UploadStatus;
  error_message?: string | null;
  attempts: number;
  file_path: string;
  created_at: string;
  completed_at?: string | null;
}

export type LogCategory = 'whatsapp' | 'notebooklm' | 'bridge' | 'server' | 'system' | 'tunnel';

export interface SystemLog {
  id: number;
  level: 'info' | 'warn' | 'error' | 'debug';
  category: LogCategory;
  message: string;
  details?: string | null;
  timestamp: string;
}

export interface SystemStatus {
  whatsapp: WhatsAppStatus;
  notebookLM: {
    authenticated: boolean;
    cookieConfigured: boolean;
    storageStateExists: boolean;
    lastTested?: string;
    testSuccess?: boolean;
    testError?: string;
  };
  tunnel?: {
    active: boolean;
    publicUrl?: string | null;
  };
  queue: {
    queuedCount: number;
    uploadingCount: number;
    completedCount: number;
    failedCount: number;
    totalProcessed: number;
  };
  system: {
    uptime: number;
    memoryUsageMb: number;
    storageUsedMb: number;
    nodeVersion: string;
  };
}
