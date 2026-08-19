import React, { useState } from 'react';
import {
  QrCode,
  Smartphone,
  CheckCircle2,
  RefreshCw,
  LogOut,
  ShieldCheck,
  AlertCircle,
  Hash,
  Copy,
  Check,
} from 'lucide-react';
import { WhatsAppStatus } from '../../../src/types.js';
import {
  requestPairingCode,
  disconnectWhatsApp,
  connectWhatsApp,
} from '../api/client.js';

interface WhatsAppLinkCardProps {
  status: WhatsAppStatus;
  qrCode?: string;
  pairingCode?: string;
  onRefresh?: () => void;
}

export const WhatsAppLinkCard: React.FC<WhatsAppLinkCardProps> = ({
  status,
  qrCode,
  pairingCode,
  onRefresh,
}) => {
  const [phoneInput, setPhoneInput] = useState('');
  const [generatedPairCode, setGeneratedPairCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeMode, setActiveMode] = useState<'qr' | 'pairing'>('qr');

  const handlePairingCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneInput.trim()) return;

    setLoading(true);
    setError(null);
    try {
      const res = await requestPairingCode(phoneInput);
      setGeneratedPairCode(res.pairingCode);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDisconnect = async () => {
    if (!confirm('Are you sure you want to unlink this WhatsApp device?')) return;
    setLoading(true);
    try {
      await disconnectWhatsApp();
      setGeneratedPairCode(null);
      if (onRefresh) onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleReconnect = async () => {
    setLoading(true);
    setError(null);
    try {
      await connectWhatsApp();
      if (onRefresh) onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const activePairCode = generatedPairCode || pairingCode || status.pairingCode;
  const activeQr = qrCode || status.qrCode;

  if (status.state === 'connected') {
    return (
      <div className="mono-card p-6 relative overflow-hidden">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-950/60 border border-emerald-800/80 flex items-center justify-center text-emerald-400">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">WhatsApp Linked Device</h3>
                <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-emerald-950 text-emerald-300 border border-emerald-800">
                  CONNECTED
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                Connected as: <span className="font-mono text-zinc-200">{status.user?.phone || status.user?.id}</span>
                {status.user?.name && <span className="text-zinc-500"> ({status.user.name})</span>}
              </p>
            </div>
          </div>

          <button
            onClick={handleDisconnect}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono text-rose-400 bg-rose-950/40 hover:bg-rose-900/60 border border-rose-900/60 rounded-md transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Unlink Device</span>
          </button>
        </div>

        <div className="mt-4 pt-4 border-t border-zinc-800/60 flex items-center justify-between text-xs text-zinc-400">
          <div className="flex items-center gap-2 font-mono">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>End-to-End Multi-Device Protocol Active</span>
          </div>
          {status.lastConnected && (
            <span className="text-zinc-500 text-[11px]">
              Active since: {new Date(status.lastConnected).toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mono-card p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-zinc-400" />
            Link WhatsApp Device
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Pair your WhatsApp account to enable automatic PDF interception from assigned groups.
          </p>
        </div>

        {/* Mode Selector Tabs */}
        <div className="flex items-center bg-zinc-900 border border-zinc-800 p-0.5 rounded-lg text-xs font-medium self-start">
          <button
            onClick={() => setActiveMode('qr')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md transition-all ${
              activeMode === 'qr'
                ? 'bg-zinc-800 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>QR Code</span>
          </button>
          <button
            onClick={() => setActiveMode('pairing')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md transition-all ${
              activeMode === 'pairing'
                ? 'bg-zinc-800 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Hash className="w-3.5 h-3.5" />
            <span>Pairing Code (VPS)</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-rose-950/50 border border-rose-800 text-xs text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {activeMode === 'qr' ? (
        <div className="flex flex-col md:flex-row items-center gap-6 bg-zinc-900/50 p-6 rounded-xl border border-zinc-800/80">
          <div className="w-48 h-48 bg-white p-2 rounded-xl flex items-center justify-center shadow-lg">
            {activeQr ? (
              <img src={activeQr} alt="WhatsApp QR Code" className="w-full h-full object-contain" />
            ) : (
              <div className="flex flex-col items-center justify-center text-zinc-500 text-xs gap-2">
                <RefreshCw className="w-6 h-6 animate-spin text-zinc-600" />
                <span>Generating QR...</span>
              </div>
            )}
          </div>

          <div className="space-y-3 text-xs text-zinc-300 max-w-md">
            <h4 className="font-semibold text-white text-sm">How to link via QR code:</h4>
            <ol className="list-decimal list-inside space-y-1.5 text-zinc-400">
              <li>Open <strong className="text-zinc-200">WhatsApp</strong> on your phone.</li>
              <li>Go to <strong className="text-zinc-200">Settings</strong> &gt; <strong className="text-zinc-200">Linked Devices</strong>.</li>
              <li>Tap <strong className="text-zinc-200">Link a Device</strong> and point your camera at this QR code.</li>
            </ol>
            <div className="pt-2 flex items-center gap-2">
              <button
                onClick={handleReconnect}
                disabled={loading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded-md font-mono transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh QR</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-zinc-900/50 p-6 rounded-xl border border-zinc-800/80">
          <form onSubmit={handlePairingCodeSubmit} className="max-w-md space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                WhatsApp Phone Number (with Country Code)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="+1 (555) 000-0000"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
                <button
                  type="submit"
                  disabled={loading || !phoneInput.trim()}
                  className="px-4 py-2 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs rounded-lg transition-colors disabled:opacity-50"
                >
                  {loading ? 'Requesting...' : 'Get Code'}
                </button>
              </div>
              <p className="text-[11px] text-zinc-500 mt-1">
                Ideal for headless cloud VPS/VMs where camera QR scanning is not available.
              </p>
            </div>

            {activePairCode && (
              <div className="p-4 bg-zinc-950 border border-zinc-800 rounded-lg text-center space-y-2">
                <span className="text-xs text-zinc-400 uppercase tracking-wider font-mono">Your Pairing Code</span>
                <div className="flex items-center justify-center gap-3">
                  <div className="text-2xl font-mono font-bold tracking-widest text-emerald-400 selection:bg-emerald-900">
                    {activePairCode}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(activePairCode)}
                    className="p-1.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 transition-colors"
                    title="Copy Code"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-500">
                  Open WhatsApp &gt; Linked Devices &gt; Link with phone number instead, then enter this 8-digit code.
                </p>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
};
