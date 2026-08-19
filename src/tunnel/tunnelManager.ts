import { spawn, ChildProcess } from 'child_process';
import EventEmitter from 'events';
import { SettingsRepository } from '../db/settingsRepository.js';
import { LogRepository } from '../db/logRepository.js';

export interface TunnelManagerOptions {
  settingsRepo: SettingsRepository;
  logRepo: LogRepository;
  port: number;
  tunnelToken?: string;
}

export class TunnelManager extends EventEmitter {
  private settingsRepo: SettingsRepository;
  private logRepo: LogRepository;
  private port: number;
  private tunnelToken?: string;
  private process: ChildProcess | null = null;
  private publicUrl: string | null = null;
  private isStarting = false;

  constructor(options: TunnelManagerOptions) {
    super();
    this.settingsRepo = options.settingsRepo;
    this.logRepo = options.logRepo;
    this.port = options.port;
    this.tunnelToken = options.tunnelToken;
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

    this.isStarting = true;
    this.logRepo.log('info', 'system', 'Initiating Cloudflare remote tunnel for secure remote UI access...');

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
          const text = data.toString();
          
          // Match https://*.trycloudflare.com
          const match = text.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/);
          if (match && match[0]) {
            this.publicUrl = match[0];
            this.settingsRepo.set('public_tunnel_url', this.publicUrl);
            this.logRepo.log('info', 'system', `🚀 Public Cloudflare Tunnel Active: ${this.publicUrl}`);
            this.emit('tunnel_ready', this.publicUrl);

            if (!resolved) {
              resolved = true;
              this.isStarting = false;
              resolve(this.publicUrl);
            }
          }
        };

        this.process.stdout?.on('data', handleOutput);
        this.process.stderr?.on('data', handleOutput);

        this.process.on('error', (err) => {
          this.isStarting = false;
          this.logRepo.log('warn', 'system', `Cloudflare tunnel process error: ${err.message}. (Install cloudflared on host to enable remote tunnel)`);
          if (!resolved) {
            resolved = true;
            resolve(null);
          }
        });

        this.process.on('exit', (code) => {
          this.isStarting = false;
          this.publicUrl = null;
          this.process = null;
          this.settingsRepo.delete('public_tunnel_url');
          this.emit('tunnel_stopped');
          if (!resolved) {
            resolved = true;
            resolve(null);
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
        this.logRepo.log('warn', 'system', `Could not spawn cloudflared: ${(err as Error).message}`);
        resolve(null);
      }
    });
  }

  public stop(): void {
    if (this.process) {
      try {
        this.process.kill('SIGTERM');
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
