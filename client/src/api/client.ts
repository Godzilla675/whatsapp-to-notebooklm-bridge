import {
  SystemStatus,
  WhatsAppStatus,
  WhatsAppGroup,
  GroupMapping,
  UploadRecord,
  SystemLog,
} from '../../../src/types.js';

const API_BASE = '/api';

export async function fetchStatus(): Promise<SystemStatus> {
  const res = await fetch(`${API_BASE}/status`);
  if (!res.ok) throw new Error('Failed to fetch system status');
  return res.json();
}

export async function fetchWhatsAppStatus(): Promise<WhatsAppStatus> {
  const res = await fetch(`${API_BASE}/whatsapp/status`);
  if (!res.ok) throw new Error('Failed to fetch WhatsApp status');
  return res.json();
}

export async function fetchWhatsAppGroups(): Promise<WhatsAppGroup[]> {
  const res = await fetch(`${API_BASE}/whatsapp/groups`);
  if (!res.ok) throw new Error('Failed to fetch WhatsApp groups');
  return res.json();
}

export async function requestPairingCode(phoneNumber: string): Promise<{ pairingCode: string }> {
  const res = await fetch(`${API_BASE}/whatsapp/pair-code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phoneNumber }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to generate pairing code');
  }
  return res.json();
}

export async function disconnectWhatsApp(): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE}/whatsapp/disconnect`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to disconnect WhatsApp');
  return res.json();
}

export async function connectWhatsApp(): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE}/whatsapp/connect`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to start WhatsApp connection');
  return res.json();
}

export async function fetchMappings(): Promise<GroupMapping[]> {
  const res = await fetch(`${API_BASE}/mappings`);
  if (!res.ok) throw new Error('Failed to fetch mappings');
  return res.json();
}

export async function createMapping(data: {
  whatsapp_group_id: string;
  whatsapp_group_name: string;
  notebook_id: string;
  notebook_name: string;
  is_active?: number;
  auto_upload?: number;
  filename_filter?: string;
}): Promise<GroupMapping> {
  const res = await fetch(`${API_BASE}/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to save mapping');
  }
  return res.json();
}

export async function updateMapping(
  id: number,
  data: Partial<GroupMapping>
): Promise<GroupMapping> {
  const res = await fetch(`${API_BASE}/mappings/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to update mapping');
  return res.json();
}

export async function deleteMapping(id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/mappings/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete mapping');
}

export async function fetchUploads(params?: {
  status?: string;
  limit?: number;
  offset?: number;
}): Promise<{ items: UploadRecord[]; total: number }> {
  const query = new URLSearchParams();
  if (params?.status) query.set('status', params.status);
  if (params?.limit) query.set('limit', String(params.limit));
  if (params?.offset) query.set('offset', String(params.offset));

  const res = await fetch(`${API_BASE}/uploads?${query.toString()}`);
  if (!res.ok) throw new Error('Failed to fetch uploads');
  return res.json();
}

export async function retryUpload(id: number): Promise<UploadRecord> {
  const res = await fetch(`${API_BASE}/uploads/retry/${id}`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to retry upload');
  return res.json();
}

export async function manualUploadPdf(
  file: File,
  notebookId: string,
  sourceName?: string
): Promise<UploadRecord> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('notebookId', notebookId);
  if (sourceName) formData.append('sourceName', sourceName);

  const res = await fetch(`${API_BASE}/uploads/manual`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Manual upload failed');
  }
  return res.json();
}

export async function fetchSettings(): Promise<Record<string, unknown>> {
  const res = await fetch(`${API_BASE}/settings`);
  if (!res.ok) throw new Error('Failed to fetch settings');
  return res.json();
}

export async function saveSettings(
  data: Record<string, unknown>
): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE}/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to save settings');
  return res.json();
}

export async function verifyGoogleSession(
  cookies?: string
): Promise<{ authenticated: boolean; error?: string }> {
  const res = await fetch(`${API_BASE}/settings/verify-google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ google_cookies: cookies }),
  });
  if (!res.ok) throw new Error('Google session verification failed');
  return res.json();
}

export async function fetchLogs(limit = 100): Promise<SystemLog[]> {
  const res = await fetch(`${API_BASE}/logs?limit=${limit}`);
  if (!res.ok) throw new Error('Failed to fetch logs');
  return res.json();
}

export async function clearLogs(): Promise<void> {
  await fetch(`${API_BASE}/logs`, { method: 'DELETE' });
}
