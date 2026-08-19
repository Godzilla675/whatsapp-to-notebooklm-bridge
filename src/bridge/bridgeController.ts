import EventEmitter from 'events';
import fs from 'fs';
import path from 'path';
import { MappingRepository } from '../db/mappingRepository.js';
import { UploadRepository } from '../db/uploadRepository.js';
import { SettingsRepository } from '../db/settingsRepository.js';
import { LogRepository } from '../db/logRepository.js';
import { WhatsAppClient } from '../whatsapp/client.js';
import { QueueWorker } from '../notebooklm/queueWorker.js';
import { computeFileHash, matchesFilenameFilter, PdfMessageMetadata } from '../whatsapp/messageParser.js';
import { UploadRecord } from '../types.js';

export interface BridgeControllerOptions {
  mappingRepo: MappingRepository;
  uploadRepo: UploadRepository;
  settingsRepo: SettingsRepository;
  logRepo: LogRepository;
  whatsappClient: WhatsAppClient;
  queueWorker: QueueWorker;
}

export class BridgeController extends EventEmitter {
  private mappingRepo: MappingRepository;
  private uploadRepo: UploadRepository;
  private settingsRepo: SettingsRepository;
  private logRepo: LogRepository;
  private whatsappClient: WhatsAppClient;
  private queueWorker: QueueWorker;

  private onPdfReceivedBound: (data: { metadata: PdfMessageMetadata & { filePath: string }; buffer: Buffer; groupName?: string }) => void;
  private onJobCompletedBound: (item: UploadRecord) => void;
  private onJobFailedBound: (item: UploadRecord) => void;
  private onStatusBound: (status: unknown) => void;

  constructor(options: BridgeControllerOptions) {
    super();
    this.mappingRepo = options.mappingRepo;
    this.uploadRepo = options.uploadRepo;
    this.settingsRepo = options.settingsRepo;
    this.logRepo = options.logRepo;
    this.whatsappClient = options.whatsappClient;
    this.queueWorker = options.queueWorker;

    this.onPdfReceivedBound = this.handlePdfReceived.bind(this);
    this.onJobCompletedBound = this.handleJobCompleted.bind(this);
    this.onJobFailedBound = this.handleJobFailed.bind(this);
    this.onStatusBound = this.handleWhatsAppStatus.bind(this);

    this.whatsappClient.on('pdf_received', this.onPdfReceivedBound);
    this.whatsappClient.on('status', this.onStatusBound);

    this.queueWorker.on('job_completed', this.onJobCompletedBound);
    this.queueWorker.on('job_failed', this.onJobFailedBound);
  }

  public destroy(): void {
    this.whatsappClient.off('pdf_received', this.onPdfReceivedBound);
    this.whatsappClient.off('status', this.onStatusBound);
    this.queueWorker.off('job_completed', this.onJobCompletedBound);
    this.queueWorker.off('job_failed', this.onJobFailedBound);
  }

  private handleWhatsAppStatus(status: unknown): void {
    this.emit('whatsapp_status', status);
  }

  private async handlePdfReceived(data: {
    metadata: PdfMessageMetadata & { filePath: string };
    buffer: Buffer;
    groupName?: string;
  }): Promise<void> {
    const { metadata, buffer, groupName } = data;
    const resolvedGroupName = groupName || metadata.groupId;

    this.logRepo.log(
      'info',
      'whatsapp',
      `PDF received in ${resolvedGroupName}: ${metadata.fileName} (${(metadata.fileSize / 1024).toFixed(1)} KB)`
    );

    // 1. Check mapping
    const mapping = this.mappingRepo.findByGroupId(metadata.groupId);
    if (!mapping) {
      this.logRepo.log(
        'debug',
        'bridge',
        `No mapping configured for group ${resolvedGroupName} (${metadata.groupId}). Skipping auto-upload.`
      );
      return;
    }

    if (!mapping.is_active || !mapping.auto_upload) {
      this.logRepo.log(
        'info',
        'bridge',
        `Mapping for ${resolvedGroupName} is inactive or auto-upload is disabled. Skipping.`
      );
      return;
    }

    // 2. Check filename filter regex
    if (!matchesFilenameFilter(metadata.fileName, mapping.filename_filter)) {
      this.logRepo.log(
        'info',
        'bridge',
        `File ${metadata.fileName} filtered out by pattern: ${mapping.filename_filter}`
      );
      return;
    }

    // 3. Check deduplication hash
    const fileHash = computeFileHash(buffer);
    const existing = this.uploadRepo.findByHashAndGroup(fileHash, metadata.groupId);
    if (existing) {
      this.logRepo.log(
        'info',
        'bridge',
        `File ${metadata.fileName} already processed in group ${resolvedGroupName} (Hash: ${fileHash.substring(0, 8)}). Skipping duplicate.`
      );
      return;
    }

    // 4. Create upload record
    const record = this.uploadRepo.create({
      file_name: metadata.fileName,
      file_hash: fileHash,
      file_size: metadata.fileSize,
      source_group_id: metadata.groupId,
      source_group_name: resolvedGroupName,
      sender_name: metadata.senderName,
      target_notebook_id: mapping.notebook_id,
      file_path: metadata.filePath,
    });

    this.logRepo.log(
      'info',
      'bridge',
      `Queued upload for ${metadata.fileName} -> NotebookLM Notebook: ${mapping.notebook_name} (${mapping.notebook_id})`
    );

    this.emit('upload_queued', record);
    this.queueWorker.trigger();

    // 5. Send Webhook notification if configured
    this.sendWebhookNotification({
      event: 'upload_queued',
      fileName: metadata.fileName,
      group: resolvedGroupName,
      notebook: mapping.notebook_name,
      notebookId: mapping.notebook_id,
    });
  }

  private handleJobCompleted(item: UploadRecord): void {
    this.logRepo.log(
      'info',
      'notebooklm',
      `Successfully uploaded ${item.file_name} to NotebookLM (${item.target_notebook_id})`
    );
    this.emit('upload_completed', item);

    this.sendWebhookNotification({
      event: 'upload_completed',
      fileName: item.file_name,
      group: item.source_group_name,
      notebookId: item.target_notebook_id,
    });
  }

  private handleJobFailed(item: UploadRecord): void {
    this.logRepo.log(
      'error',
      'notebooklm',
      `Failed to upload ${item.file_name} after ${item.attempts} attempts: ${item.error_message}`
    );
    this.emit('upload_failed', item);

    this.sendWebhookNotification({
      event: 'upload_failed',
      fileName: item.file_name,
      group: item.source_group_name,
      notebookId: item.target_notebook_id,
      error: item.error_message || 'Unknown error',
    });
  }

  public manualUpload(
    targetNotebookId: string,
    filePath: string,
    fileName: string,
    fileSize: number,
    sourceGroupName = 'Manual Upload'
  ): UploadRecord {
    const buffer = fs.readFileSync(filePath);
    const fileHash = computeFileHash(buffer);

    const record = this.uploadRepo.create({
      file_name: fileName,
      file_hash: fileHash,
      file_size: fileSize,
      source_group_id: 'manual',
      source_group_name: sourceGroupName,
      sender_name: 'Admin UI',
      target_notebook_id: targetNotebookId,
      file_path: filePath,
    });

    this.logRepo.log(
      'info',
      'bridge',
      `Manual upload queued for ${fileName} -> Notebook: ${targetNotebookId}`
    );

    this.emit('upload_queued', record);
    this.queueWorker.trigger();
    return record;
  }

  public cleanupOldFiles(daysRetention: number, downloadsDir: string): number {
    if (!fs.existsSync(downloadsDir) || daysRetention <= 0) return 0;

    const now = Date.now();
    const maxAgeMs = daysRetention * 24 * 60 * 60 * 1000;
    let deletedCount = 0;

    try {
      const files = fs.readdirSync(downloadsDir);
      for (const file of files) {
        const fullPath = path.join(downloadsDir, file);
        const stat = fs.statSync(fullPath);
        if (stat.isFile() && now - stat.mtimeMs > maxAgeMs) {
          fs.unlinkSync(fullPath);
          deletedCount++;
        }
      }
    } catch (err) {
      console.error('Error during cleanupOldFiles:', err);
    }

    return deletedCount;
  }

  private async sendWebhookNotification(payload: Record<string, unknown>): Promise<void> {
    const webhookUrl = this.settingsRepo.get('webhook_url');
    if (!webhookUrl || !webhookUrl.startsWith('http')) return;

    try {
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          timestamp: new Date().toISOString(),
          app: 'WhatsApp-NotebookLM-Bridge',
        }),
      });
    } catch (err) {
      console.error('Failed to dispatch webhook notification:', err);
    }
  }
}
