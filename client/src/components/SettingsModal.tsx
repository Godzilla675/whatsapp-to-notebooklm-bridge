import React, { useState, useEffect } from 'react';
import {
  Settings,
  Key,
  CheckCircle2,
  AlertCircle,
  RotateCw,
  Bell,
  Trash2,
  Globe,
  Shield,
  HelpCircle,
  Copy,
  Check,
  Lock,
} from 'lucide-react';
import { fetchSettings, saveSettings, verifyGoogleSession, toggleTunnel } from '../api/client.js';

interface SettingsModalProps {
  onSaved?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ onSaved }) => {
  const [googleCookies, setGoogleCookies] = useState('');
  const [autoPurgeDays, setAutoPurgeDays] = useState('7');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [playwrightHeadless, setPlaywrightHeadless] = useState(true);
  const [appPassword, setAppPassword] = useState('159357258654');
  const [tunnelActive, setTunnelActive] = useState(false);
  const [publicTunnelUrl, setPublicTunnelUrl] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [tunnelLoading, setTunnelLoading] = useState(false);
  const [copiedTunnel, setCopiedTunnel] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<{
    authenticated: boolean;
    error?: string;
  } | null>(null);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const data = await fetchSettings();
      if (data.google_cookies) setGoogleCookies(String(data.google_cookies));
      if (data.auto_purge_days) setAutoPurgeDays(String(data.auto_purge_days));
      if (data.webhook_url) setWebhookUrl(String(data.webhook_url));
      if (data.app_password) setAppPassword(String(data.app_password));
      if (data.public_tunnel_url) setPublicTunnelUrl(String(data.public_tunnel_url));
      if (data.tunnel_active !== undefined) setTunnelActive(Boolean(data.tunnel_active));
      if (data.playwright_headless !== undefined) {
        setPlaywrightHeadless(data.playwright_headless === 'true' || data.playwright_headless === true);
      }
    } catch (err) {
      console.error('Failed to load settings:', err);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSaveSuccess(false);

    try {
      await saveSettings({
        google_cookies: googleCookies,
        auto_purge_days: autoPurgeDays,
        webhook_url: webhookUrl,
        app_password: appPassword,
        playwright_headless: String(playwrightHeadless),
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 4000);
      if (onSaved) onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleTunnel = async () => {
    setTunnelLoading(true);
    try {
      const res = await toggleTunnel(!tunnelActive);
      setTunnelActive(res.active);
      setPublicTunnelUrl(res.publicUrl);
      if (onSaved) onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setTunnelLoading(false);
    }
  };

  const handleCopyTunnel = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedTunnel(true);
    setTimeout(() => setCopiedTunnel(false), 2000);
  };

  const handleVerify = async () => {
    setVerifying(true);
    setVerifyResult(null);
    setError(null);

    try {
      const res = await verifyGoogleSession(googleCookies.trim() || undefined);
      setVerifyResult(res);
    } catch (err) {
      setVerifyResult({
        authenticated: false,
        error: (err as Error).message,
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="mono-card p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <Settings className="w-4 h-4 text-zinc-400" />
          Bridge Configuration & Security
        </h2>
        <p className="text-xs text-zinc-400 mt-1">
          Manage remote access tunnels, device passcode security, Google authentication, and storage maintenance.
        </p>
      </div>

      {saveSuccess && (
        <div className="p-3 bg-emerald-950/60 border border-emerald-800 rounded-lg text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>Configuration saved and applied successfully.</span>
        </div>
      )}

      {error && (
        <div className="p-3 bg-rose-950/60 border border-rose-800 rounded-lg text-xs text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6 text-xs">
        {/* Remote Access / Cloudflare Tunnel */}
        <div className="bg-zinc-900/40 p-5 rounded-xl border border-zinc-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Globe className="w-4 h-4 text-sky-400" />
                Remote Access & Public HTTPS Tunnel
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Exposes the Web UI securely via Cloudflare without opening router ports or firewall rules on your VPS.
              </p>
            </div>

            <button
              type="button"
              onClick={handleToggleTunnel}
              disabled={tunnelLoading}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-mono text-[11px] border transition-colors ${
                tunnelActive
                  ? 'bg-rose-950/80 text-rose-300 border-rose-800 hover:bg-rose-900/40'
                  : 'bg-sky-950/80 text-sky-300 border-sky-800 hover:bg-sky-900/40'
              }`}
            >
              {tunnelLoading ? (
                <RotateCw className="w-3 h-3 animate-spin" />
              ) : (
                <Globe className="w-3 h-3" />
              )}
              <span>{tunnelActive ? 'Stop Tunnel' : 'Start Remote Tunnel'}</span>
            </button>
          </div>

          {publicTunnelUrl && (
            <div className="p-3.5 bg-zinc-950 border border-zinc-800 rounded-lg flex items-center justify-between gap-3">
              <div className="truncate">
                <div className="text-[10px] text-zinc-500 font-mono uppercase">Live Public URL</div>
                <a
                  href={publicTunnelUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-mono text-sky-400 hover:underline truncate block"
                >
                  {publicTunnelUrl}
                </a>
              </div>
              <button
                type="button"
                onClick={() => handleCopyTunnel(publicTunnelUrl)}
                className="p-2 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition-colors flex-shrink-0"
                title="Copy Public Link"
              >
                {copiedTunnel ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          )}
        </div>

        {/* Device Passcode Security */}
        <div className="bg-zinc-900/40 p-5 rounded-xl border border-zinc-800 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-zinc-400" />
              Device Access Passcode
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Required for any new device accessing the Web UI. Once authenticated, devices are remembered permanently.
            </p>
          </div>

          <div>
            <label className="block font-medium text-zinc-300 mb-1">
              Master Access Passcode
            </label>
            <input
              type="text"
              value={appPassword}
              onChange={(e) => setAppPassword(e.target.value)}
              className="w-64 px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
            />
            <p className="text-[11px] text-zinc-500 mt-1 font-mono">
              Default: <code>159357258654</code>
            </p>
          </div>
        </div>

        {/* Google Authentication Section */}
        <div className="bg-zinc-900/40 p-5 rounded-xl border border-zinc-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Key className="w-4 h-4 text-zinc-400" />
              Google NotebookLM Authentication
            </h3>
            <button
              type="button"
              onClick={handleVerify}
              disabled={verifying || !googleCookies.trim()}
              className="flex items-center gap-1.5 px-3 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded-md font-mono text-[11px] transition-colors disabled:opacity-50"
            >
              <RotateCw className={`w-3 h-3 ${verifying ? 'animate-spin' : ''}`} />
              <span>{verifying ? 'Verifying Session...' : 'Test Connection'}</span>
            </button>
          </div>

          {verifyResult && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
                verifyResult.authenticated
                  ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                  : 'bg-rose-950/60 border-rose-800 text-rose-300'
              }`}
            >
              {verifyResult.authenticated ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  <span>Google NotebookLM session verified successfully! Playwright can authenticate.</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
                  <span>Verification failed: {verifyResult.error}</span>
                </>
              )}
            </div>
          )}

          <div>
            <label className="block font-medium text-zinc-300 mb-1.5">
              Google Account Cookies (Header String)
            </label>
            <textarea
              rows={4}
              placeholder="SID=...; HSID=...; SSID=...; APISID=...; SAPISID=...; __Secure-1PSID=..."
              value={googleCookies}
              onChange={(e) => setGoogleCookies(e.target.value)}
              className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-white font-mono text-[11px] placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
            />
          </div>

          {/* Quick Guide / How-To */}
          <div className="p-3.5 bg-zinc-950/70 border border-zinc-800/80 rounded-lg space-y-2 text-zinc-400 text-[11px]">
            <div className="font-semibold text-zinc-200 flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5 text-zinc-400" />
              How to obtain your Google session cookies:
            </div>
            <ol className="list-decimal list-inside space-y-1 text-zinc-400">
              <li>Open <a href="https://notebooklm.google.com" target="_blank" rel="noreferrer" className="text-zinc-200 underline">notebooklm.google.com</a> in your Chrome/Firefox browser while logged in.</li>
              <li>Press <kbd className="bg-zinc-800 px-1 py-0.5 rounded text-zinc-300">F12</kbd> (DevTools) &gt; Go to <strong>Application</strong> / <strong>Storage</strong> &gt; <strong>Cookies</strong> &gt; <code>https://notebooklm.google.com</code>.</li>
              <li>Or use the browser extension <em>Cookie-Editor</em>, click <strong>Export</strong> &gt; <strong>Export as Header String</strong>.</li>
              <li>Paste the full string into the field above and click <strong>Test Connection</strong>.</li>
            </ol>
          </div>
        </div>

        {/* System & Storage Automation */}
        <div className="bg-zinc-900/40 p-5 rounded-xl border border-zinc-800 space-y-4">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-zinc-400" />
            Storage & Maintenance
          </h3>

          <div>
            <label className="block font-medium text-zinc-300 mb-1">
              Auto-Purge Download Cache (Days)
            </label>
            <input
              type="number"
              min="1"
              max="90"
              value={autoPurgeDays}
              onChange={(e) => setAutoPurgeDays(e.target.value)}
              className="w-40 px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
            />
            <p className="text-[11px] text-zinc-500 mt-1">
              Automatically deletes downloaded PDF staging files older than this number of days.
            </p>
          </div>
        </div>

        {/* Webhooks & Alerts */}
        <div className="bg-zinc-900/40 p-5 rounded-xl border border-zinc-800 space-y-4">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Bell className="w-4 h-4 text-zinc-400" />
            Webhook Notifications (Optional)
          </h3>

          <div>
            <label className="block font-medium text-zinc-300 mb-1">
              Webhook URL (Discord / Slack / Telegram Relay)
            </label>
            <input
              type="url"
              placeholder="https://discord.com/api/webhooks/... or https://your-server.com/notify"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
            />
            <p className="text-[11px] text-zinc-500 mt-1">
              Sends an HTTP POST payload whenever a PDF is intercepted, queued, or successfully synced.
            </p>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2 bg-zinc-100 hover:bg-white text-zinc-950 font-medium rounded-lg transition-colors flex items-center gap-2 disabled:opacity-50"
          >
            {loading ? <RotateCw className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
            <span>Save Settings</span>
          </button>
        </div>
      </form>
    </div>
  );
};
