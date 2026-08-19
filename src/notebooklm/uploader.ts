import { chromium, Browser, BrowserContext } from 'playwright';
import fs from 'fs';
import { BrowserSessionManager, parseCookieString } from './browserSession.js';

export interface UploaderOptions {
  storageStatePath: string;
  headless?: boolean;
}

export interface UploadResult {
  success: boolean;
  sourceTitle: string;
  error?: string;
}

export interface VerifySessionResult {
  authenticated: boolean;
  userEmail?: string;
  error?: string;
}

export class NotebookLmUploader {
  private sessionManager: BrowserSessionManager;
  private headless: boolean;

  constructor(options: UploaderOptions) {
    this.sessionManager = new BrowserSessionManager(options.storageStatePath);
    this.headless = options.headless !== undefined ? options.headless : true;
  }

  public getSessionManager(): BrowserSessionManager {
    return this.sessionManager;
  }

  public async verifySession(customCookieString?: string): Promise<VerifySessionResult> {
    let browser: Browser | null = null;
    let context: BrowserContext | null = null;

    try {
      browser = await chromium.launch({
        headless: this.headless,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
        ],
      });

      const storagePath = this.sessionManager.getStorageStatePath();
      if (customCookieString) {
        context = await browser.newContext();
        const cookies = parseCookieString(customCookieString);
        await context.addCookies(cookies);
      } else if (storagePath && fs.existsSync(storagePath)) {
        context = await browser.newContext({ storageState: storagePath });
      } else {
        return {
          authenticated: false,
          error: 'No Google cookies or storage session configured',
        };
      }

      const page = await context.newPage();
      await page.goto('https://notebooklm.google.com', {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });

      const url = page.url();
      if (url.includes('accounts.google.com') || url.includes('signin')) {
        return {
          authenticated: false,
          error: 'Redirected to Google Sign-In: cookies expired or invalid',
        };
      }

      // Check for notebooklm header or home element
      await page.waitForTimeout(3000);
      const isHome = await page.locator('text=NotebookLM').count() > 0 || !page.url().includes('signin');

      return {
        authenticated: isHome,
        error: isHome ? undefined : 'Could not confirm NotebookLM authenticated home page',
      };
    } catch (err) {
      return {
        authenticated: false,
        error: (err as Error).message,
      };
    } finally {
      if (context) await context.close().catch(() => {});
      if (browser) await browser.close().catch(() => {});
    }
  }

  public async uploadPdf(
    notebookId: string,
    filePath: string,
    fileName: string
  ): Promise<UploadResult> {
    if (!fs.existsSync(filePath)) {
      throw new Error(`PDF file not found at path: ${filePath}`);
    }

    const storagePath = this.sessionManager.getStorageStatePath();
    if (!storagePath) {
      throw new Error('Google cookies/session not configured. Please set them in settings.');
    }

    let browser: Browser | null = null;
    let context: BrowserContext | null = null;

    try {
      browser = await chromium.launch({
        headless: this.headless,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
        ],
      });

      context = await browser.newContext({
        storageState: storagePath,
      });

      const page = await context.newPage();
      const notebookUrl = `https://notebooklm.google.com/notebook/${notebookId}`;

      await page.goto(notebookUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 45000,
      });

      if (page.url().includes('accounts.google.com') || page.url().includes('signin')) {
        throw new Error('Session expired: redirected to Google Sign-In. Update cookies in settings.');
      }

      // Wait for NotebookLM interface to load
      await page.waitForTimeout(3000);

      // Try locating file input directly or trigger file chooser
      const fileInput = page.locator('input[type="file"]');
      const fileInputCount = await fileInput.count();

      if (fileInputCount > 0) {
        await fileInput.first().setInputFiles(filePath);
      } else {
        // Look for "Add source" or "+" button
        const addSourceBtn = page.locator(
          'button:has-text("Add source"), button:has-text("Add sources"), [aria-label*="Add source"], [aria-label*="Upload"], [data-tooltip*="Add source"]'
        );

        if (await addSourceBtn.count() > 0) {
          const [fileChooser] = await Promise.all([
            page.waitForEvent('filechooser', { timeout: 10000 }).catch(() => null),
            addSourceBtn.first().click().catch(() => {}),
          ]);

          if (fileChooser) {
            await fileChooser.setFiles(filePath);
          } else {
            // Check if modal opened containing file input
            await page.waitForTimeout(1500);
            const modalInput = page.locator('input[type="file"]');
            if (await modalInput.count() > 0) {
              await modalInput.first().setInputFiles(filePath);
            } else {
              // Click "Upload files" / "PDF" button inside dialog
              const uploadCard = page.locator('text="Upload sources", text="PDF", text="Files", text="Upload"');
              if (await uploadCard.count() > 0) {
                const [fc] = await Promise.all([
                  page.waitForEvent('filechooser', { timeout: 10000 }).catch(() => null),
                  uploadCard.first().click().catch(() => {}),
                ]);
                if (fc) {
                  await fc.setFiles(filePath);
                }
              }
            }
          }
        } else {
          // If no obvious button, inject file into any available file input or trigger drop
          const anyInput = page.locator('input[type="file"]');
          if (await anyInput.count() > 0) {
            await anyInput.first().setInputFiles(filePath);
          } else {
            throw new Error('Could not find Add Source button or file input in NotebookLM');
          }
        }
      }

      // Wait for upload progress to finish (typically 3-10s)
      await page.waitForTimeout(6000);

      return {
        success: true,
        sourceTitle: fileName,
      };
    } catch (err) {
      throw new Error(`NotebookLM upload failed: ${(err as Error).message}`);
    } finally {
      if (context) await context.close().catch(() => {});
      if (browser) await browser.close().catch(() => {});
    }
  }
}
