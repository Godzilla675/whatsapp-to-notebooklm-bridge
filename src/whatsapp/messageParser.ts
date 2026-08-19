import crypto from 'crypto';
import type { WAMessage, proto } from '@whiskeysockets/baileys';

export interface PdfMessageMetadata {
  messageId: string;
  groupId: string;
  senderJid?: string;
  senderName?: string;
  fileName: string;
  fileSize: number;
  mimetype: string;
  caption?: string;
  timestamp: number;
}

export function isGroupJid(jid?: string | null): boolean {
  if (!jid) return false;
  return jid.endsWith('@g.us');
}

/**
 * Recursively unwrap nested message wrappers (ephemeral, viewOnce, documentWithCaption, etc.)
 */
export function getInnerMessage(msg: WAMessage | proto.IMessage | null | undefined): proto.IMessage | null {
  if (!msg) return null;

  let currentMsg: proto.IMessage | null = (msg as WAMessage).message || (msg as proto.IMessage);
  if (!currentMsg) return null;

  // Unwrap ephemeral message wrapper
  if (currentMsg.ephemeralMessage?.message) {
    currentMsg = currentMsg.ephemeralMessage.message;
  }

  // Unwrap view once message wrapper
  if (currentMsg.viewOnceMessage?.message) {
    currentMsg = currentMsg.viewOnceMessage.message;
  }
  if (currentMsg.viewOnceMessageV2?.message) {
    currentMsg = currentMsg.viewOnceMessageV2.message;
  }

  // Unwrap document with caption message wrapper
  if (currentMsg.documentWithCaptionMessage?.message) {
    currentMsg = currentMsg.documentWithCaptionMessage.message;
  }

  return currentMsg;
}

export function isPdfDocument(msg: WAMessage | proto.IMessage): boolean {
  const inner = getInnerMessage(msg);
  if (!inner) return false;

  const doc = inner.documentMessage;
  if (!doc) return false;

  const mimetype = (doc.mimetype || '').toLowerCase();
  const fileName = (doc.fileName || '').toLowerCase();

  if (mimetype.includes('application/pdf') || mimetype.includes('pdf')) {
    return true;
  }

  if (fileName.endsWith('.pdf')) {
    return true;
  }

  return false;
}

export function extractPdfMetadata(msg: WAMessage): PdfMessageMetadata | null {
  const inner = getInnerMessage(msg);
  if (!inner || !isPdfDocument(msg)) return null;

  const doc = inner.documentMessage!;
  const key = msg.key || {};
  const rawFileName = doc.fileName || `document_${Date.now()}.pdf`;
  const sanitizedFileName = rawFileName.replace(/[/\\?%*:|"<>]/g, '_');

  return {
    messageId: key.id || `msg_${Date.now()}`,
    groupId: key.remoteJid || '',
    senderJid: key.participant || key.remoteJid || undefined,
    senderName: msg.pushName || undefined,
    fileName: sanitizedFileName,
    fileSize: typeof doc.fileLength === 'number' ? doc.fileLength : Number(doc.fileLength || 0),
    mimetype: doc.mimetype || 'application/pdf',
    caption: doc.caption || undefined,
    timestamp: typeof msg.messageTimestamp === 'number'
      ? msg.messageTimestamp
      : Number(msg.messageTimestamp || Math.floor(Date.now() / 1000)),
  };
}

export function computeFileHash(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function matchesFilenameFilter(fileName: string, filterRegex?: string | null): boolean {
  if (!filterRegex || filterRegex.trim() === '') {
    return true;
  }
  try {
    const regex = new RegExp(filterRegex, 'i');
    return regex.test(fileName);
  } catch {
    // If invalid regex pattern, fallback to substring match
    return fileName.toLowerCase().includes(filterRegex.toLowerCase());
  }
}
