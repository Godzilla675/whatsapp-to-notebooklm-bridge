import EventEmitter from 'events';
import fs from 'fs';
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
  autoCleanupFiles?: boolean;
}

export class QueueWorker extends EventEmitter {
  private uploadRepo: UploadRepository;
  private settingsRepo: SettingsRepository;
  private uploader: NotebookLmUploader;
  private maxRetries: number;
  private concurrency: number;
  private pollIntervalMs: number;
  private autoCleanupFiles: boolean;
  private isRunning = false;
  private activeJobs = 0;
  private activeJobIds = new Set<number>();
  private isDraining = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(options: QueueWorkerOptions) {
    super();
    this.uploadRepo = options.uploadRepo;
    this.settingsRepo = options.settingsRepo;
    this.uploader = options.uploader;
    this.maxRetries = options.maxRetries ?? 3;
    this.concurrency = options.concurrency ?? 1;
    this.pollIntervalMs = options.pollIntervalMs ?? 3000;
    this.autoCleanupFiles = options.autoCleanupFiles ?? true;
  }

  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.scheduleNext();
    this.trigger();
  }

  public stop(): void {
    this.isRunning = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  public getActiveJobsCount(): number {
    return this.activeJobs;
  }

  public isQueueRunning(): boolean {
    return this.isRunning;
  }

  public trigger(): void {
    if (!this.isRunning) return;
    this.drainQueue().catch((err) => {
      console.error('Error during queue drain:', err);
    });
  }

  private scheduleNext(): void {
    if (!this.isRunning) return;
    if (this.timer) clearTimeout(this.timer);

    this.timer = setTimeout(async () => {
      if (this.isRunning) {
        await this.drainQueue().catch((err) => {
          console.error('Error in periodic queue worker drain:', err);
        });
      }
      this.scheduleNext();
    }, this.pollIntervalMs);
  }

  /**
   * Concurrently processes queued jobs up to the concurrency limit.
   */
  public async drainQueue(): Promise<void> {
    if (this.isDraining || !this.isRunning) return;
    this.isDraining = true;

    try {
      while (this.isRunning && this.activeJobs < this.concurrency) {
        const item = this.claimNextItem();
        if (!item) break;

        // Process job asynchronously without blocking next dispatch
        this.processJob(item).finally(() => {
          this.trigger();
        });
      }
    } finally {
      this.isDraining = false;
    }
  }

  /**
   * Atomically claims the next queued upload record to prevent race conditions.
   */
  private claimNextItem(): UploadRecord | null {
    // If uploadRepo provides atomic claimNextQueued, use it
    if (typeof this.uploadRepo.claimNextQueued === 'function') {
      const item = this.uploadRepo.claimNextQueued();
      if (item) {
        this.activeJobIds.add(item.id);
        this.activeJobs++;
        return item;
      }
      return null;
    }

    // Fallback: claim via getNextQueued with in-memory lock
    const item = this.uploadRepo.getNextQueued();
    if (!item || this.activeJobIds.has(item.id)) {
      return null;
    }

    this.activeJobIds.add(item.id);
    this.activeJobs++;
    this.uploadRepo.updateStatus(item.id, 'uploading');
    return item;
  }

  /**
   * Executes single upload job lifecycle with retry and cleanup handling.
   */
  private async processJob(item: UploadRecord): Promise<boolean> {
    this.emit('job_started', item);

    try {
      // Perform Playwright upload to NotebookLM
      await this.uploader.uploadPdf(
        item.target_notebook_id,
        item.file_path,
        item.file_name
      );

      // 3. Mark completed in database
      const completed = this.uploadRepo.updateStatus(item.id, 'completed')!;
      this.emit('job_completed', completed);

      // 4. Safe temporary file cleanup on success if enabled
      this.handleFileCleanup(item.file_path, 'upload_completed');

      return true;
    } catch (err) {
      const errorMsg = (err as Error).message;
      const currentAttempts = item.attempts;

      if (currentAttempts >= this.maxRetries) {
        const failed = this.uploadRepo.updateStatus(item.id, 'failed', errorMsg)!;
        this.emit('job_failed', { ...failed, error_message: errorMsg });
      } else {
        // Return to queue for subsequent retry attempt
        this.uploadRepo.updateStatus(
          item.id,
          'queued',
          `Attempt ${currentAttempts} failed: ${errorMsg}`
        );
        this.emit('job_retry', { id: item.id, attempts: currentAttempts, error: errorMsg });
      }

      return false;
    } finally {
      this.activeJobIds.delete(item.id);
      this.activeJobs = Math.max(0, this.activeJobs - 1);
    }
  }

  /**
   * Backward-compatible helper to process a single queued job directly.
   */
  public async processNext(): Promise<boolean> {
    if (this.activeJobs >= this.concurrency) return false;

    const item = this.claimNextItem();
    if (!item) return false;

    return await this.processJob(item);
  }

  /**
   * Cleans up temporary PDF files from cache safely without crashing.
   */
  private handleFileCleanup(filePath: string, reason: string): void {
    const isCleanupEnabled =
      this.autoCleanupFiles &&
      this.settingsRepo.get('auto_cleanup_files', 'true') !== 'false';

    if (!isCleanupEnabled || !filePath) return;

    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        this.emit('file_cleaned', { filePath, reason });
      }
    } catch (err) {
      console.warn(`Failed to clean up temporary PDF file at ${filePath}:`, (err as Error).message);
    }
  }
}
