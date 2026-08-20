import { spawn, ChildProcess } from 'child_process';
import EventEmitter from 'events';
import { SettingsRepository } from '../db/settingsRepository.js';
import { LogRepository } from '../db/logRepository.js';

export interface TunnelManagerOptions {
  settingsRepo: SettingsRepository;
  logRepo: LogRepository;
  port: number;
  tunnelToken?: string;
  autoRestart?: boolean;
}

export class TunnelManager extends EventEmitter {
  private settingsRepo: SettingsRepository;
  private logRepo: LogRepository;
  private port: number;
  private tunnelToken?: string;
  private autoRestart: boolean;

  private process: ChildProcess | null = null;
  private publicUrl: string | null = null;
  private isStarting = false;
  private isExplicitlyStopped = false;
  private restartTimeout: NodeJS.Timeout | null = null;
  private restartCount = 0;

  constructor(options: TunnelManagerOptions) {
    super();
    this.settingsRepo = options.settingsRepo;
    this.logRepo = options.logRepo;
    this.port = options.port;
    this.tunnelToken = options.tunnelToken;
    this.autoRestart = options.autoRestart !== false;
  }

  public getPublicUrl(): string | null {
    return this.publicUrl || this.settingsRepo.get('public_tunnel_url') || null;
  }

  public isRunning(): boolean {
    return this.process !== null && !this.process.killed;
  }

  public async start(): Promise<string | null> {
    if (this.isRunning() || this.isStarting) {
      return this.publicUrl;
    }

    if (this.restartTimeout) {
      clearTimeout(this.restartTimeout);
      this.restartTimeout = null;
    }

    this.isExplicitlyStopped = false;
    this.isStarting = true;
    this.logRepo.log('info', 'tunnel', 'Initiating Cloudflare remote tunnel for secure remote UI access...');

    return new Promise((resolve) => {
      let resolved = false;

      const args = this.tunnelToken
        ? ['tunnel', 'run', '--token', this.tunnelToken]
        : ['tunnel', '--url', `http://localhost:${this.port}`, '--no-autoupdate'];

      try {
        this.process = spawn('cloudflared', args, {
          stdio: ['ignore', 'pipe', 'pipe'],
          env: process.env,
        });

        const handleOutput = (data: Buffer) => {
          const rawText = data.toString();
          // Strip ANSI escape sequences for clean parsing
          const text = rawText.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');

          // 1. Check for trycloudflare public URL
          // Match https://[subdomain].trycloudflare.com (case insensitive)
          const urlMatch = text.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/i);
          if (urlMatch && urlMatch[0]) {
            const detectedUrl = urlMatch[0].toLowerCase();
            this.publicUrl = detectedUrl;
            this.settingsRepo.set('public_tunnel_url', detectedUrl);
            this.logRepo.log('info', 'tunnel', `🚀 Public Cloudflare Tunnel Active: ${detectedUrl}`);
            this.emit('tunnel_ready', detectedUrl);
            this.restartCount = 0; // Reset restart count on successful connection

            if (!resolved) {
              resolved = true;
              this.isStarting = false;
              resolve(this.publicUrl);
            }
          }

          // 2. Check for Named Tunnel connection confirmation
          if (this.tunnelToken && (text.includes('Registered tunnel connection') || text.includes('Connection registered'))) {
            this.logRepo.log('info', 'tunnel', '🚀 Cloudflare Named Tunnel connection established.');
            this.restartCount = 0;
            if (!resolved) {
              resolved = true;
              this.isStarting = false;
              resolve('named_tunnel_active');
            }
          }

          // 3. Error and Warning Log Capturing
          const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
          for (const line of lines) {
            const lower = line.toLowerCase();
            if (lower.includes('err') || lower.includes('error') || lower.includes('fatal') || lower.includes('failed to serve')) {
              this.logRepo.log('error', 'tunnel', line);
            } else if (lower.includes('wrn') || lower.includes('warn') || lower.includes('retrying')) {
              this.logRepo.log('warn', 'tunnel', line);
            }
          }
        };

        this.process.stdout?.on('data', handleOutput);
        this.process.stderr?.on('data', handleOutput);

        this.process.on('error', (err) => {
          this.isStarting = false;
          this.logRepo.log('warn', 'tunnel', `Cloudflare tunnel process error: ${err.message}. (Ensure cloudflared is installed on host)`);
          if (!resolved) {
            resolved = true;
            resolve(null);
          }
          this.scheduleRestart();
        });

        this.process.on('exit', (code, signal) => {
          this.isStarting = false;
          this.publicUrl = null;
          this.process = null;
          this.settingsRepo.delete('public_tunnel_url');
          this.emit('tunnel_stopped');

          if (!resolved) {
            resolved = true;
            resolve(null);
          }

          if (!this.isExplicitlyStopped) {
            this.logRepo.log(
              'warn',
              'tunnel',
              `Cloudflare tunnel exited unexpectedly (code: ${code}, signal: ${signal}). Scheduling automatic reconnection...`
            );
            this.scheduleRestart();
          }
        });

        // 15-second timeout fallback if URL regex not captured immediately
        setTimeout(() => {
          if (!resolved) {
            resolved = true;
            this.isStarting = false;
            resolve(this.publicUrl);
          }
        }, 15000);

      } catch (err) {
        this.isStarting = false;
        this.logRepo.log('warn', 'tunnel', `Could not spawn cloudflared: ${(err as Error).message}`);
        resolve(null);
      }
    });
  }

  private scheduleRestart(): void {
    if (this.isExplicitlyStopped || !this.autoRestart) {
      return;
    }

    if (this.restartTimeout) {
      clearTimeout(this.restartTimeout);
    }

    // Exponential backoff with 30s cap
    this.restartCount += 1;
    const delay = Math.min(5000 * Math.pow(1.5, Math.min(this.restartCount - 1, 4)), 30000);

    this.logRepo.log('info', 'tunnel', `Tunnel reconnect attempt #${this.restartCount} in ${(delay / 1000).toFixed(0)}s...`);

    this.restartTimeout = setTimeout(() => {
      this.restartTimeout = null;
      if (!this.isExplicitlyStopped && !this.isRunning()) {
        this.start().catch((err) => {
          this.logRepo.log('error', 'tunnel', `Automatic tunnel restart failed: ${(err as Error).message}`);
        });
      }
    }, delay);
  }

  public stop(): void {
    this.isExplicitlyStopped = true;
    if (this.restartTimeout) {
      clearTimeout(this.restartTimeout);
      this.restartTimeout = null;
    }

    if (this.process) {
      try {
        this.process.kill('SIGTERM');
        // Force kill after 2s if still alive
        const proc = this.process;
        setTimeout(() => {
          if (proc && !proc.killed) {
            try {
              proc.kill('SIGKILL');
            } catch {
              // Ignore
            }
          }
        }, 2000);
      } catch {
        // Ignore kill error
      }
      this.process = null;
    }

    this.publicUrl = null;
    this.settingsRepo.delete('public_tunnel_url');
    this.emit('tunnel_stopped');
  }
}

