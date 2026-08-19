import EventEmitter from 'events';
import { UploadRepository } from '../db/uploadRepository.js';
import { SettingsRepository } from '../db/settingsRepository.js';
import { NotebookLmUploader } from './uploader.js';
import { UploadRecord } from '../types.js';

export interface QueueWorkerOptions {
  uploadRepo: UploadRepository;
  settingsRepo: SettingsRepository;
  uploader: NotebookLmUploader;
  maxRetries?: number;
  concurrency?: number;
  pollIntervalMs?: number;
}

export class QueueWorker extends EventEmitter {
  private uploadRepo: UploadRepository;
  private settingsRepo: SettingsRepository;
  private uploader: NotebookLmUploader;
  private maxRetries: number;
  private concurrency: number;
  private pollIntervalMs: number;
  private isRunning = false;
  private activeJobs = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(options: QueueWorkerOptions) {
    super();
    this.uploadRepo = options.uploadRepo;
    this.settingsRepo = options.settingsRepo;
    this.uploader = options.uploader;
    this.maxRetries = options.maxRetries ?? 3;
    this.concurrency = options.concurrency ?? 1;
    this.pollIntervalMs = options.pollIntervalMs ?? 3000;
  }

  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.scheduleNext();
  }

  public stop(): void {
    this.isRunning = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  public trigger(): void {
    if (this.isRunning && this.activeJobs < this.concurrency) {
      this.processNext().catch((err) => {
        console.error('Error in triggered queue worker:', err);
      });
    }
  }

  private scheduleNext(): void {
    if (!this.isRunning) return;
    if (this.timer) clearTimeout(this.timer);

    this.timer = setTimeout(async () => {
      if (this.isRunning && this.activeJobs < this.concurrency) {
        await this.processNext().catch((err) => {
          console.error('Error in periodic queue worker:', err);
        });
      }
      this.scheduleNext();
    }, this.pollIntervalMs);
  }

  public async processNext(): Promise<boolean> {
    if (this.activeJobs >= this.concurrency) return false;

    const item = this.uploadRepo.getNextQueued();
    if (!item) return false;

    this.activeJobs++;
    this.uploadRepo.updateStatus(item.id, 'uploading');
    this.emit('job_started', item);

    try {
      await this.uploader.uploadPdf(
        item.target_notebook_id,
        item.file_path,
        item.file_name
      );

      const completed = this.uploadRepo.updateStatus(item.id, 'completed')!;
      this.emit('job_completed', completed);
      this.activeJobs--;
      return true;
    } catch (err) {
      const errorMsg = (err as Error).message;
      const currentAttempts = item.attempts + 1;

      if (currentAttempts >= this.maxRetries) {
        const failed = this.uploadRepo.updateStatus(item.id, 'failed', errorMsg)!;
        this.emit('job_failed', { ...failed, error_message: errorMsg });
      } else {
        // Return to queue for retry
        this.uploadRepo.updateStatus(item.id, 'queued', `Attempt ${currentAttempts} failed: ${errorMsg}`);
        this.emit('job_retry', { id: item.id, attempts: currentAttempts, error: errorMsg });
      }

      this.activeJobs--;
      return false;
    }
  }
}
