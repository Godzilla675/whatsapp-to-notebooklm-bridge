import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {
  isPdfDocument,
  getInnerMessage,
  extractPdfMetadata,
  sanitizeFileName,
  computeFileHashFromFile,
  matchesFilenameFilter,
} from '../../src/whatsapp/messageParser.js';
import type { WAMessage } from '@whiskeysockets/baileys';

describe('WhatsApp Message Parser Deep Unwrapping & Robustness', () => {
  it('should deeply unwrap nested wrappers: ephemeral -> viewOnceV2 -> documentWithCaption', () => {
    const deeplyNestedMsg = {
      key: {
        id: 'MSG_DEEP_001',
        remoteJid: '120363000000000000@g.us',
        participant: '15550001111@s.whatsapp.net',
      },
      pushName: 'Alice Researcher',
      messageTimestamp: 1700000000,
      message: {
        ephemeralMessage: {
          message: {
            viewOnceMessageV2: {
              message: {
                documentWithCaptionMessage: {
                  message: {
                    documentMessage: {
                      mimetype: 'application/pdf',
                      fileName: 'Quantum_Computing_Lecture.pdf',
                      fileLength: 1048576,
                      caption: 'Read section 3 before seminar',
                    },
                  },
                },
              },
            },
          },
        },
      },
    } as unknown as WAMessage;

    expect(isPdfDocument(deeplyNestedMsg)).toBe(true);

    const inner = getInnerMessage(deeplyNestedMsg);
    expect(inner?.documentMessage?.fileName).toBe('Quantum_Computing_Lecture.pdf');

    const meta = extractPdfMetadata(deeplyNestedMsg);
    expect(meta).not.toBeNull();
    expect(meta?.messageId).toBe('MSG_DEEP_001');
    expect(meta?.groupId).toBe('120363000000000000@g.us');
    expect(meta?.senderName).toBe('Alice Researcher');
    expect(meta?.fileName).toBe('Quantum_Computing_Lecture.pdf');
    expect(meta?.fileSize).toBe(1048576);
    expect(meta?.caption).toBe('Read section 3 before seminar');
  });

  it('should unwrap interactive and template message documents', () => {
    const templateMsg = {
      key: { id: 'TPL_001', remoteJid: '123@g.us' },
      message: {
        templateMessage: {
          hydratedTemplate: {
            documentMessage: {
              mimetype: 'application/pdf',
              fileName: 'Brochure.pdf',
              fileLength: 50000,
            },
          },
        },
      },
    } as unknown as WAMessage;

    expect(isPdfDocument(templateMsg)).toBe(true);
    const meta = extractPdfMetadata(templateMsg);
    expect(meta?.fileName).toBe('Brochure.pdf');
  });

  it('should handle protobuf Long objects for fileLength and messageTimestamp without NaN', () => {
    const longObjMsg = {
      key: { id: 'LONG_001', remoteJid: '123@g.us' },
      messageTimestamp: { toNumber: () => 1712345678, low: 1712345678, high: 0 },
      message: {
        documentMessage: {
          mimetype: 'application/pdf',
          fileName: 'Heavy_Archive.pdf',
          fileLength: { toNumber: () => 52428800, low: 52428800, high: 0 },
        },
      },
    } as unknown as WAMessage;

    expect(isPdfDocument(longObjMsg)).toBe(true);
    const meta = extractPdfMetadata(longObjMsg);
    expect(meta?.fileSize).toBe(52428800);
    expect(meta?.timestamp).toBe(1712345678);
  });

  describe('sanitizeFileName', () => {
    it('should strip illegal Windows and Linux path characters', () => {
      expect(sanitizeFileName('test/file\\name:with*illegal?"chars|<>.pdf')).toBe('test_file_name_with_illegal_chars.pdf');
      expect(sanitizeFileName('  ...hidden file.pdf  ')).toBe('hidden file.pdf');
      expect(sanitizeFileName('')).toContain('.pdf');
    });

    it('should enforce .pdf extension and truncate excessively long names', () => {
      const veryLongName = 'a'.repeat(250) + '.pdf';
      const sanitized = sanitizeFileName(veryLongName);
      expect(sanitized.length).toBeLessThanOrEqual(180);
      expect(sanitized.endsWith('.pdf')).toBe(true);
    });
  });

  it('should stream-compute SHA-256 hash from file on disk', async () => {
    const tempFile = path.join(os.tmpdir(), `test_hash_${Date.now()}.pdf`);
    fs.writeFileSync(tempFile, 'Sample PDF content for stream hashing');

    const hash = await computeFileHashFromFile(tempFile);
    expect(hash).toBeDefined();
    expect(hash.length).toBe(64);

    fs.unlinkSync(tempFile);
  });

  it('should match regex filter and handle invalid regex safely', () => {
    expect(matchesFilenameFilter('Biology_Lecture_1.pdf', '^Biology_.*\\.pdf$')).toBe(true);
    expect(matchesFilenameFilter('Chemistry_Lecture_1.pdf', '^Biology_.*\\.pdf$')).toBe(false);

    // Invalid regex pattern should fallback to substring search without throwing
    expect(matchesFilenameFilter('Lecture_[Special].pdf', '[Special')).toBe(true);
  });
});
