import crypto from 'crypto';
import fs from 'fs';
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

/**
 * Check if the given JID represents a WhatsApp Group
 */
export function isGroupJid(jid?: string | null): boolean {
  if (!jid || typeof jid !== 'string') return false;
  return jid.endsWith('@g.us');
}

/**
 * Check if the given JID represents a Broadcast list or status
 */
export function isBroadcastJid(jid?: string | null): boolean {
  if (!jid || typeof jid !== 'string') return false;
  return jid.endsWith('@broadcast') || jid === 'status@broadcast';
}

/**
 * Iteratively unwrap all deeply nested message wrappers:
 * - ephemeralMessage
 * - viewOnceMessage / viewOnceMessageV2 / viewOnceMessageV2Extension
 * - documentWithCaptionMessage
 * - protocolMessage.editedMessage / editedMessage.message
 * - templateMessage (hydratedTemplate / hydratedFourRowTemplate)
 * - interactiveMessage (header / nativeFlow)
 * - buttonsMessage / listMessage
 * - groupMentionedMessage / botInvokeMessage / associatedChildMessage / deviceSentMessage
 */
export function getInnerMessage(msg: WAMessage | proto.IMessage | null | undefined): proto.IMessage | null {
  if (!msg) return null;

  let currentMsg: any = (msg as WAMessage).message || (msg as proto.IMessage);
  if (!currentMsg || typeof currentMsg !== 'object') return null;

  const MAX_UNWRAP_DEPTH = 15;
  let depth = 0;

  while (currentMsg && depth < MAX_UNWRAP_DEPTH) {
    depth++;
    let unwrapped = false;

    // Ephemeral
    if (currentMsg.ephemeralMessage?.message) {
      currentMsg = currentMsg.ephemeralMessage.message;
      unwrapped = true;
      continue;
    }

    // View Once
    if (currentMsg.viewOnceMessage?.message) {
      currentMsg = currentMsg.viewOnceMessage.message;
      unwrapped = true;
      continue;
    }
    if (currentMsg.viewOnceMessageV2?.message) {
      currentMsg = currentMsg.viewOnceMessageV2.message;
      unwrapped = true;
      continue;
    }
    if (currentMsg.viewOnceMessageV2Extension?.message) {
      currentMsg = currentMsg.viewOnceMessageV2Extension.message;
      unwrapped = true;
      continue;
    }

    // Document with Caption
    if (currentMsg.documentWithCaptionMessage?.message) {
      currentMsg = currentMsg.documentWithCaptionMessage.message;
      unwrapped = true;
      continue;
    }

    // Edited messages
    if (currentMsg.protocolMessage?.editedMessage) {
      currentMsg = currentMsg.protocolMessage.editedMessage;
      unwrapped = true;
      continue;
    }
    if (currentMsg.editedMessage?.message) {
      currentMsg = currentMsg.editedMessage.message;
      unwrapped = true;
      continue;
    }

    // Template messages
    if (currentMsg.templateMessage?.hydratedTemplate?.documentMessage) {
      currentMsg = { documentMessage: currentMsg.templateMessage.hydratedTemplate.documentMessage };
      unwrapped = true;
      continue;
    }
    if (currentMsg.templateMessage?.hydratedFourRowTemplate?.documentMessage) {
      currentMsg = { documentMessage: currentMsg.templateMessage.hydratedFourRowTemplate.documentMessage };
      unwrapped = true;
      continue;
    }
    if (currentMsg.templateMessage?.hydratedTemplate?.templateMessage) {
      currentMsg = currentMsg.templateMessage.hydratedTemplate.templateMessage;
      unwrapped = true;
      continue;
    }

    // Interactive messages
    if (currentMsg.interactiveMessage?.header?.documentMessage) {
      currentMsg = { documentMessage: currentMsg.interactiveMessage.header.documentMessage };
      unwrapped = true;
      continue;
    }

    // Bot Invoke / Group Mentioned / Child Messages
    if (currentMsg.botInvokeMessage?.message) {
      currentMsg = currentMsg.botInvokeMessage.message;
      unwrapped = true;
      continue;
    }
    if (currentMsg.groupMentionedMessage?.message) {
      currentMsg = currentMsg.groupMentionedMessage.message;
      unwrapped = true;
      continue;
    }
    if (currentMsg.associatedChildMessage?.message) {
      currentMsg = currentMsg.associatedChildMessage.message;
      unwrapped = true;
      continue;
    }
    if (currentMsg.deviceSentMessage?.message) {
      currentMsg = currentMsg.deviceSentMessage.message;
      unwrapped = true;
      continue;
    }

    // If no further wrapper matched, break out
    if (!unwrapped) {
      break;
    }
  }

  return currentMsg;
}

/**
 * Helper to safely extract proto.IDocumentMessage from an unwrapped message
 */
export function getDocumentMessage(msg: WAMessage | proto.IMessage | null | undefined): proto.Message.IDocumentMessage | null {
  const inner = getInnerMessage(msg);
  if (!inner) return null;

  if (inner.documentMessage) {
    return inner.documentMessage;
  }
  if ((inner as any).interactiveMessage?.header?.documentMessage) {
    return (inner as any).interactiveMessage.header.documentMessage;
  }
  if ((inner as any).templateMessage?.hydratedTemplate?.documentMessage) {
    return (inner as any).templateMessage.hydratedTemplate.documentMessage;
  }

  return null;
}

/**
 * Determine if a WhatsApp message is a PDF document
 */
export function isPdfDocument(msg: WAMessage | proto.IMessage | null | undefined): boolean {
  const doc = getDocumentMessage(msg);
  if (!doc) return false;

  const mimetype = (doc.mimetype || '').toLowerCase().trim();
  const fileName = (doc.fileName || doc.title || '').toLowerCase().trim();

  // Known PDF mimetypes
  if (
    mimetype === 'application/pdf' ||
    mimetype === 'application/x-pdf' ||
    mimetype === 'application/acrobat' ||
    mimetype === 'applications/vnd.pdf' ||
    mimetype === 'text/pdf' ||
    mimetype.includes('pdf')
  ) {
    return true;
  }

  // Fallback: Check extension if mimetype is generic (e.g. application/octet-stream)
  if (fileName.endsWith('.pdf') || fileName.includes('.pdf?')) {
    return true;
  }

  return false;
}

/**
 * Safely parse protobuf Long / bigint / string / number to a JavaScript number
 */
function parseSafeNumber(val: unknown, defaultVal = 0): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : defaultVal;
  }
  if (typeof val === 'bigint') {
    return Number(val);
  }
  if (typeof val === 'string') {
    const num = Number(val);
    return Number.isFinite(num) ? num : defaultVal;
  }
  if (val && typeof val === 'object') {
    // Protobuf Long object support
    if (typeof (val as any).toNumber === 'function') {
      return (val as any).toNumber();
    }
    if ('low' in (val as any)) {
      return Number((val as any).low);
    }
  }
  return defaultVal;
}

/**
 * Sanitize a filename to be cross-platform safe (Windows, macOS, Linux)
 */
export function sanitizeFileName(name: string, fallback = `document_${Date.now()}.pdf`): string {
  if (!name || typeof name !== 'string') {
    return fallback;
  }

  // 1. Strip trailing .pdf extension before sanitizing the basename
  let base = name.trim().replace(/\.pdf$/i, '');

  // 2. Remove path traversal & illegal OS characters: / \ ? % * : | " < > and control chars
  base = base
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/_+/g, '_')
    .trim();

  // 3. Remove leading/trailing dots, underscores, and spaces (Windows reserved)
  base = base.replace(/^[.\s_]+|[.\s_]+$/g, '');

  // 4. Limit length to prevent MAX_PATH filesystem overflow (180 chars max)
  if (base.length > 175) {
    base = base.substring(0, 175);
  }

  if (!base) {
    return fallback;
  }

  return `${base}.pdf`;
}

/**
 * Extract structured metadata from a WhatsApp PDF message
 */
export function extractPdfMetadata(msg: WAMessage): PdfMessageMetadata | null {
  if (!msg || !isPdfDocument(msg)) return null;

  const doc = getDocumentMessage(msg);
  if (!doc) return null;

  const key = msg.key || {};
  const rawFileName = doc.fileName || doc.title || `document_${Date.now()}.pdf`;
  const sanitizedFileName = sanitizeFileName(rawFileName);

  const rawSize = parseSafeNumber(doc.fileLength, 0);
  const rawTimestamp = parseSafeNumber(msg.messageTimestamp, Math.floor(Date.now() / 1000));

  const groupId = key.remoteJid || '';
  const senderJid = key.participant || (msg as any).participant || key.remoteJid || undefined;
  const senderName = msg.pushName || undefined;

  return {
    messageId: key.id || `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    groupId,
    senderJid,
    senderName,
    fileName: sanitizedFileName,
    fileSize: rawSize,
    mimetype: doc.mimetype || 'application/pdf',
    caption: doc.caption || undefined,
    timestamp: rawTimestamp,
  };
}

/**
 * Compute SHA-256 hash of an in-memory buffer
 */
export function computeFileHash(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Stream-compute SHA-256 hash of a file on disk (memory-efficient for large files)
 */
export async function computeFileHashFromFile(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);

    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', (err) => reject(err));
  });
}

/**
 * Safely test if a filename matches an optional regex filter or fallback string
 */
export function matchesFilenameFilter(fileName: string, filterRegex?: string | null): boolean {
  if (!filterRegex || filterRegex.trim() === '') {
    return true;
  }

  const trimmedFilter = filterRegex.trim();

  try {
    const regex = new RegExp(trimmedFilter, 'i');
    return regex.test(fileName);
  } catch {
    // If invalid regex pattern, fallback to case-insensitive substring match
    return fileName.toLowerCase().includes(trimmedFilter.toLowerCase());
  }
}
