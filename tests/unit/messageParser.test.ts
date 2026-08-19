import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import {
  isGroupJid,
  isPdfDocument,
  extractPdfMetadata,
  computeFileHash,
  matchesFilenameFilter,
  getInnerMessage,
} from '../../src/whatsapp/messageParser.js';
import type { WAMessage } from '@whiskeysockets/baileys';

describe('WhatsApp Message Parser (TDD)', () => {
  describe('isGroupJid', () => {
    it('should correctly identify group JIDs', () => {
      expect(isGroupJid('123456789-987654@g.us')).toBe(true);
      expect(isGroupJid('120363028392819283@g.us')).toBe(true);
      expect(isGroupJid('123456789@s.whatsapp.net')).toBe(false);
      expect(isGroupJid('')).toBe(false);
      expect(isGroupJid(undefined)).toBe(false);
    });
  });

  describe('isPdfDocument', () => {
    it('should detect PDF by documentMessage mimetype', () => {
      const msg = {
        message: {
          documentMessage: {
            mimetype: 'application/pdf',
            fileName: 'sample_doc.pdf',
            fileLength: 1024,
          },
        },
      } as unknown as WAMessage;

      expect(isPdfDocument(msg)).toBe(true);
    });

    it('should unwrap ephemeral messages containing PDF documents', () => {
      const msg = {
        message: {
          ephemeralMessage: {
            message: {
              documentMessage: {
                mimetype: 'application/pdf',
                fileName: 'disappearing_lecture.pdf',
                fileLength: 4096,
              },
            },
          },
        },
      } as unknown as WAMessage;

      expect(isPdfDocument(msg)).toBe(true);
      const meta = extractPdfMetadata(msg);
      expect(meta?.fileName).toBe('disappearing_lecture.pdf');
    });

    it('should detect PDF by filename extension even if mimetype is octet-stream', () => {
      const msg = {
        message: {
          documentMessage: {
            mimetype: 'application/octet-stream',
            fileName: 'Research_Paper.PDF',
            fileLength: 2048,
          },
        },
      } as unknown as WAMessage;

      expect(isPdfDocument(msg)).toBe(true);
    });

    it('should return false for non-PDF documents and images', () => {
      const imageMsg = {
        message: {
          imageMessage: {
            mimetype: 'image/jpeg',
          },
        },
      } as unknown as WAMessage;

      const docxMsg = {
        message: {
          documentMessage: {
            mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            fileName: 'notes.docx',
          },
        },
      } as unknown as WAMessage;

      expect(isPdfDocument(imageMsg)).toBe(false);
      expect(isPdfDocument(docxMsg)).toBe(false);
    });

    it('should return false for empty or text messages', () => {
      const textMsg = {
        message: {
          conversation: 'Hello everyone!',
        },
      } as unknown as WAMessage;

      expect(isPdfDocument(textMsg)).toBe(false);
    });
  });

  describe('extractPdfMetadata', () => {
    it('should extract correct metadata from document message', () => {
      const msg = {
        key: {
          remoteJid: '120363028392819283@g.us',
          id: 'MSG_12345',
          participant: '99887766@s.whatsapp.net',
        },
        pushName: 'Dr. John Doe',
        messageTimestamp: 1700000000,
        message: {
          documentMessage: {
            mimetype: 'application/pdf',
            fileName: 'Calculus_Exam_2026.pdf',
            fileLength: 524288,
            caption: 'Here is the midterm study guide',
          },
        },
      } as unknown as WAMessage;

      const metadata = extractPdfMetadata(msg);
      expect(metadata).not.toBeNull();
      expect(metadata?.messageId).toBe('MSG_12345');
      expect(metadata?.groupId).toBe('120363028392819283@g.us');
      expect(metadata?.fileName).toBe('Calculus_Exam_2026.pdf');
      expect(metadata?.fileSize).toBe(524288);
      expect(metadata?.caption).toBe('Here is the midterm study guide');
      expect(metadata?.senderName).toBe('Dr. John Doe');
    });
  });

  describe('computeFileHash', () => {
    it('should compute consistent SHA-256 hash of buffer', () => {
      const buffer = Buffer.from('Mock PDF Content 123456');
      const expectedHash = crypto.createHash('sha256').update(buffer).digest('hex');
      expect(computeFileHash(buffer)).toBe(expectedHash);
    });
  });

  describe('matchesFilenameFilter', () => {
    it('should match regex pattern if provided', () => {
      expect(matchesFilenameFilter('Biology_Unit_1.pdf', 'Biology.*\\.pdf')).toBe(true);
      expect(matchesFilenameFilter('Chemistry_Unit_1.pdf', 'Biology.*\\.pdf')).toBe(false);
    });

    it('should return true if no filter provided or filter is empty', () => {
      expect(matchesFilenameFilter('Any_File.pdf', null)).toBe(true);
      expect(matchesFilenameFilter('Any_File.pdf', '')).toBe(true);
      expect(matchesFilenameFilter('Any_File.pdf', undefined)).toBe(true);
    });
  });
});
