import { chromium, Browser, BrowserContext, Page } from 'playwright';
import fs from 'fs';
import path from 'path';
import { BrowserSessionManager, parseCookieString } from './browserSession.js';

export interface UploaderOptions {
  storageStatePath: string;
  headless?: boolean;
  uploadTimeoutMs?: number;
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

export const CHROMIUM_STEALTH_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-gpu',
  '--disable-blink-features=AutomationControlled',
  '--disable-infobars',
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--window-size=1920,1080',
  '--start-maximized',
  '--no-first-run',
  '--no-default-browser-check',
];

export const DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export class NotebookLmUploader {
  private sessionManager: BrowserSessionManager;
  private headless: boolean;
  private uploadTimeoutMs: number;

  constructor(options: UploaderOptions) {
    this.sessionManager = new BrowserSessionManager(options.storageStatePath);
    this.headless = options.headless !== undefined ? options.headless : true;
    this.uploadTimeoutMs = options.uploadTimeoutMs ?? 60000;
  }

  public getSessionManager(): BrowserSessionManager {
    return this.sessionManager;
  }

  private async createBrowserContext(
    browser: Browser,
    customCookieString?: string
  ): Promise<BrowserContext> {
    const storagePath = this.sessionManager.getStorageStatePath();
    let context: BrowserContext;

    const contextOptions = {
      userAgent: DESKTOP_USER_AGENT,
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
      isMobile: false,
      hasTouch: false,
      locale: 'en-US',
      timezoneId: 'America/New_York',
      extraHTTPHeaders: {
        'Accept-Language': 'en-US,en;q=0.9',
        'Sec-Ch-Ua': '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
        'Sec-Ch-Ua-Mobile': '?0',
        'Sec-Ch-Ua-Platform': '"Windows"',
      },
    };

    if (customCookieString) {
      context = await browser.newContext(contextOptions);
      const cookies = parseCookieString(customCookieString);
      if (cookies.length > 0) {
        await context.addCookies(cookies);
      }
    } else if (storagePath && fs.existsSync(storagePath)) {
      context = await browser.newContext({
        ...contextOptions,
        storageState: storagePath,
      });
    } else {
      context = await browser.newContext(contextOptions);
    }

    // Apply anti-detection stealth init scripts
    await context.addInitScript(() => {
      // Conceal navigator.webdriver
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined,
      });

      // Mock window.chrome
      (window as unknown as { chrome: unknown }).chrome = {
        runtime: {},
        loadTimes: () => {},
        csi: () => {},
        app: {},
      };

      // Mock navigator plugins & languages
      Object.defineProperty(navigator, 'languages', {
        get: () => ['en-US', 'en'],
      });

      Object.defineProperty(navigator, 'plugins', {
        get: () => [1, 2, 3, 4, 5],
      });
    });

    return context;
  }

  public async verifySession(customCookieString?: string): Promise<VerifySessionResult> {
    let browser: Browser | null = null;
    let context: BrowserContext | null = null;

    try {
      const storagePath = this.sessionManager.getStorageStatePath();
      if (!customCookieString && (!storagePath || !fs.existsSync(storagePath))) {
        return {
          authenticated: false,
          error: 'No Google session cookies configured. Please paste your Google cookies in settings.',
        };
      }

      browser = await chromium.launch({
        headless: this.headless,
        args: CHROMIUM_STEALTH_ARGS,
      });

      context = await this.createBrowserContext(browser, customCookieString);
      const page = await context.newPage();

      await page.goto('https://notebooklm.google.com', {
        waitUntil: 'domcontentloaded',
        timeout: 35000,
      });

      // Wait a moment for dynamic client redirects or auth checks
      await page.waitForTimeout(2500);

      const currentUrl = page.url();

      // 1. Google Sign-In redirect check
      if (
        currentUrl.includes('accounts.google.com/v3/signin') ||
        currentUrl.includes('accounts.google.com/signin') ||
        currentUrl.includes('ServiceLogin') ||
        currentUrl.includes('signin/identifier')
      ) {
        return {
          authenticated: false,
          error: 'Google session expired or invalid: redirected to Google Sign-In. Please update cookies.',
        };
      }

      // 2. Security / 2FA Challenge checkpoint check
      if (
        currentUrl.includes('accounts.google.com/v2/challenge') ||
        currentUrl.includes('deniedsignin') ||
        currentUrl.includes('checkpoint')
      ) {
        return {
          authenticated: false,
          error: 'Google account security challenge or 2FA checkpoint required. Please export fresh cookies from a browser where you are logged in.',
        };
      }

      const pageContent = await page.content().catch(() => '');

      // 3. Region / Country restriction check
      if (
        pageContent.includes('not currently available in your country') ||
        pageContent.includes('Unsupported region')
      ) {
        return {
          authenticated: false,
          error: 'Google NotebookLM is not available in your server region. Cloud VM IP may be blocked or restricted.',
        };
      }

      // 4. Workspace Administrator restriction check
      if (
        pageContent.includes('disabled by your administrator') ||
        pageContent.includes('Workspace administrator')
      ) {
        return {
          authenticated: false,
          error: 'NotebookLM is disabled for your Google Workspace domain. Please use a personal Google account or enable it in Workspace Admin.',
        };
      }

      // 5. Confirm authenticated home UI
      const homeIndicators = [
        'text="NotebookLM"',
        'text="New notebook"',
        'text="Create new notebook"',
        'button:has-text("New notebook")',
        'button:has-text("Create")',
        '[aria-label*="Google Account"]',
        '[aria-label*="NotebookLM"]',
      ];

      let isHome = false;
      for (const selector of homeIndicators) {
        if ((await page.locator(selector).count()) > 0) {
          isHome = true;
          break;
        }
      }

      // If URL is notebooklm.google.com without signin redirect, consider authenticated
      if (!isHome && currentUrl.startsWith('https://notebooklm.google.com') && !currentUrl.includes('accounts.google')) {
        isHome = true;
      }

      if (!isHome) {
        return {
          authenticated: false,
          error: 'Could not confirm NotebookLM authenticated home page. Session might be invalid.',
        };
      }

      // 6. Extract user identity / email if available
      let userEmail: string | undefined;
      try {
        const accountLocator = page.locator(
          'button[aria-label*="@"], a[aria-label*="@"], [aria-label*="Google Account:"], img[alt*="@"]'
        );
        if ((await accountLocator.count()) > 0) {
          const rawLabel =
            (await accountLocator.first().getAttribute('aria-label')) ||
            (await accountLocator.first().getAttribute('alt')) ||
            '';
          const match = rawLabel.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
          if (match) {
            userEmail = match[1];
          }
        }
      } catch {
        // Non-fatal, profile extraction is optional
      }

      // If custom cookies were provided and verified, save them to storageState
      if (customCookieString && isHome) {
        this.sessionManager.saveCookiesAsStorageState(customCookieString);
      }

      return {
        authenticated: true,
        userEmail,
      };
    } catch (err) {
      return {
        authenticated: false,
        error: `Session verification error: ${(err as Error).message}`,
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
    if (!storagePath || !fs.existsSync(storagePath)) {
      throw new Error('Google session cookies not configured. Please set them in settings.');
    }

    let browser: Browser | null = null;
    let context: BrowserContext | null = null;

    try {
      browser = await chromium.launch({
        headless: this.headless,
        args: CHROMIUM_STEALTH_ARGS,
      });

      context = await this.createBrowserContext(browser);
      const page = await context.newPage();
      const notebookUrl = `https://notebooklm.google.com/notebook/${notebookId.trim()}`;

      await page.goto(notebookUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 45000,
      });

      // Wait a moment for dynamic auth checks & interface hydration
      await page.waitForTimeout(2500);

      const currentUrl = page.url();
      if (
        currentUrl.includes('accounts.google.com') ||
        currentUrl.includes('signin') ||
        currentUrl.includes('ServiceLogin')
      ) {
        throw new Error('Google session expired or invalid: redirected to Google Sign-In.');
      }

      // Check for notebook 404 or access denied
      const pageText = await page.textContent('body').catch(() => '');
      if (
        pageText &&
        (pageText.includes('Notebook not found') ||
          pageText.includes("You don't have access") ||
          pageText.includes('Unable to load notebook'))
      ) {
        throw new Error(`Notebook ID "${notebookId}" not found or access denied.`);
      }

      // Wait for any initial page loading skeleton/spinner to finish
      await page.waitForLoadState('networkidle').catch(() => {});

      // Multi-Strategy File Upload Pipeline
      let uploadTriggered = false;

      // Strategy 1: Direct File Input Injection (Visible or Hidden)
      const fileInputs = page.locator('input[type="file"]');
      const fileInputCount = await fileInputs.count();

      if (fileInputCount > 0) {
        try {
          await fileInputs.first().setInputFiles(filePath);
          uploadTriggered = true;
        } catch {
          // If direct input fails, continue to next strategy
        }
      }

      // Strategy 2: Click "Add source" / "+" button and trigger file chooser or dialog
      if (!uploadTriggered) {
        const addSourceSelectors = [
          'button:has-text("Add source")',
          'button:has-text("Add sources")',
          'button:has-text("Insert source")',
          'button:has-text("Upload files")',
          'button:has-text("Upload source")',
          'button:has-text("+ Add")',
          '[aria-label*="Add source" i]',
          '[aria-label*="Add sources" i]',
          '[aria-label*="Insert source" i]',
          '[aria-label*="Upload" i]',
          '[data-tooltip*="Add source" i]',
          '[data-test-id*="add-source"]',
          '.add-source-button',
        ];

        let addSourceBtn = null;
        for (const selector of addSourceSelectors) {
          const loc = page.locator(selector);
          if ((await loc.count()) > 0) {
            addSourceBtn = loc.first();
            break;
          }
        }

        if (addSourceBtn) {
          // Concurrently wait for file chooser or dialog
          const [fileChooser] = await Promise.all([
            page.waitForEvent('filechooser', { timeout: 7000 }).catch(() => null),
            addSourceBtn.click({ timeout: 5000 }).catch(() => {}),
          ]);

          if (fileChooser) {
            await fileChooser.setFiles(filePath);
            uploadTriggered = true;
          } else {
            // Dialog opened: inspect dialog options
            await page.waitForTimeout(1500);

            // Check if dialog contains file input
            const dialogFileInput = page.locator(
              'mat-dialog-container input[type="file"], [role="dialog"] input[type="file"], input[type="file"]'
            );
            if ((await dialogFileInput.count()) > 0) {
              await dialogFileInput.first().setInputFiles(filePath);
              uploadTriggered = true;
            } else {
              // Click "PDF" / "Upload sources" / "Files" card inside dialog
              const uploadCardSelectors = [
                'text="Upload sources"',
                'text="Upload files"',
                'text="PDF"',
                'text="Files"',
                'text="Choose files"',
                'text="Upload"',
                'button:has-text("Upload")',
                'button:has-text("PDF")',
                '[data-test-id*="upload-source"]',
              ];

              for (const cardSelector of uploadCardSelectors) {
                const card = page.locator(cardSelector);
                if ((await card.count()) > 0) {
                  const [fc] = await Promise.all([
                    page.waitForEvent('filechooser', { timeout: 7000 }).catch(() => null),
                    card.first().click().catch(() => {}),
                  ]);
                  if (fc) {
                    await fc.setFiles(filePath);
                    uploadTriggered = true;
                    break;
                  }
                }
              }
            }
          }
        }
      }

      // Strategy 3: Drag & Drop Fallback
      if (!uploadTriggered) {
        uploadTriggered = await this.performDragAndDropFallback(page, filePath, fileName);
      }

      if (!uploadTriggered) {
        throw new Error(
          'Could not find or trigger "Add source" file input / file picker in NotebookLM.'
        );
      }

      // Active Upload Confirmation & Ingestion Monitoring
      await this.waitForUploadIngestion(page, fileName, this.uploadTimeoutMs);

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

  /**
   * Dispatches synthetic HTML5 Drag & Drop event onto the NotebookLM viewport / sources panel
   */
  private async performDragAndDropFallback(
    page: Page,
    filePath: string,
    fileName: string
  ): Promise<boolean> {
    try {
      const buffer = fs.readFileSync(filePath);
      const base64Data = buffer.toString('base64');
      const mimeType = 'application/pdf';

      const dropSuccess = await page.evaluate(
        async ({ base64, name, type }) => {
          const byteCharacters = atob(base64);
          const byteNumbers = new Array(byteCharacters.length);
          for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
          }
          const byteArray = new Uint8Array(byteNumbers);
          const file = new File([byteArray], name, { type });

          const dataTransfer = new DataTransfer();
          dataTransfer.items.add(file);

          const target =
            document.querySelector('.sources-panel') ||
            document.querySelector('[role="main"]') ||
            document.querySelector('mat-drawer-content') ||
            document.body;

          if (!target) return false;

          const dragEnter = new DragEvent('dragenter', {
            bubbles: true,
            cancelable: true,
            dataTransfer,
          });
          const dragOver = new DragEvent('dragover', {
            bubbles: true,
            cancelable: true,
            dataTransfer,
          });
          const drop = new DragEvent('drop', {
            bubbles: true,
            cancelable: true,
            dataTransfer,
          });

          target.dispatchEvent(dragEnter);
          target.dispatchEvent(dragOver);
          target.dispatchEvent(drop);
          return true;
        },
        { base64: base64Data, name: fileName, type: mimeType }
      );

      return !!dropSuccess;
    } catch {
      return false;
    }
  }

  /**
   * Actively polls for upload progress completion and detects error snackbars / source cards.
   */
  private async waitForUploadIngestion(
    page: Page,
    fileName: string,
    timeoutMs: number
  ): Promise<void> {
    const startTime = Date.now();
    const cleanFileName = path.basename(fileName, path.extname(fileName));

    let sawUploadingIndicator = false;

    while (Date.now() - startTime < timeoutMs) {
      // 1. Check for error alerts or snackbars
      const alertLocators = [
        'mat-snack-bar-container',
        '[role="alert"]',
        '.error-toast',
        '.snack-bar-message',
        '[data-test-id*="error"]',
        '.mat-mdc-snack-bar-container',
      ];

      for (const alertSelector of alertLocators) {
        const alertLoc = page.locator(alertSelector);
        if ((await alertLoc.count()) > 0) {
          const alertText = (await alertLoc.first().textContent().catch(() => '')) || '';
          if (
            alertText.toLowerCase().includes('limit reached') ||
            alertText.toLowerCase().includes('exceeds') ||
            alertText.toLowerCase().includes('failed') ||
            alertText.toLowerCase().includes('error') ||
            alertText.toLowerCase().includes('unsupported')
          ) {
            throw new Error(`NotebookLM rejected upload: ${alertText.trim()}`);
          }
        }
      }

      // 2. Check for active uploading / progress indicators
      const progressLocators = [
        'mat-progress-spinner',
        'mat-progress-bar',
        '[role="progressbar"]',
        '.source-loading',
        'text="Uploading"',
        'text="Processing"',
        'text="Generating guide"',
        'text="Reading file"',
      ];

      let isProgressing = false;
      for (const progSelector of progressLocators) {
        if ((await page.locator(progSelector).count()) > 0) {
          isProgressing = true;
          sawUploadingIndicator = true;
          break;
        }
      }

      // 3. Check if source card / item containing fileName has appeared
      const sourceItemLocators = [
        `text="${fileName}"`,
        `text="${cleanFileName}"`,
        `.source-item:has-text("${cleanFileName}")`,
        `[role="listitem"]:has-text("${cleanFileName}")`,
        `[data-test-id*="source"]:has-text("${cleanFileName}")`,
      ];

      for (const sourceSelector of sourceItemLocators) {
        if ((await page.locator(sourceSelector).count()) > 0) {
          // Source card confirmed in UI!
          return;
        }
      }

      // 4. If progress indicator finished after being seen and at least 3 seconds elapsed
      if (sawUploadingIndicator && !isProgressing && Date.now() - startTime > 4000) {
        return;
      }

      // Wait 500ms before next poll tick
      await page.waitForTimeout(500);
    }

    // If timeout reached without explicit error, return if at least 6 seconds passed without error
    if (Date.now() - startTime >= timeoutMs) {
      const finalErrorCheck = await page.locator('mat-snack-bar-container, [role="alert"]').textContent().catch(() => '');
      if (finalErrorCheck && finalErrorCheck.trim()) {
        throw new Error(`NotebookLM upload failed: ${finalErrorCheck.trim()}`);
      }
    }
  }
}
