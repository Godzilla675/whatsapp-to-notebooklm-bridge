import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATA_DIR: z.string().default('./data'),
  AUTH_DIR: z.string().default('./data/baileys_auth'),
  DOWNLOADS_DIR: z.string().default('./data/downloads'),
  GOOGLE_COOKIES: z.string().optional().default(''),
  APP_PASSWORD: z.string().default('159357258654'),
  ENABLE_TUNNEL: z.preprocess((val) => val === 'true' || val === true, z.boolean().default(false)),
  CLOUDFLARE_TUNNEL_TOKEN: z.string().optional().default(''),
  PLAYWRIGHT_HEADLESS: z.preprocess((val) => val === 'true' || val === true, z.boolean().default(true)),
  MAX_CONCURRENT_UPLOADS: z.coerce.number().default(1),
  UPLOAD_RETRY_ATTEMPTS: z.coerce.number().default(3),
  AUTO_PURGE_DAYS: z.coerce.number().default(7),
  WEBHOOK_URL: z.string().optional().default(''),
});

const parsed = envSchema.parse(process.env);

export const config = {
  ...parsed,
  DATA_DIR: path.resolve(process.cwd(), parsed.DATA_DIR),
  AUTH_DIR: path.resolve(process.cwd(), parsed.AUTH_DIR),
  DOWNLOADS_DIR: path.resolve(process.cwd(), parsed.DOWNLOADS_DIR),
  DB_PATH: path.resolve(process.cwd(), parsed.DATA_DIR, 'bridge.db'),
  STORAGE_STATE_PATH: path.resolve(process.cwd(), parsed.DATA_DIR, 'google_storage_state.json'),
};

export type Config = typeof config;
