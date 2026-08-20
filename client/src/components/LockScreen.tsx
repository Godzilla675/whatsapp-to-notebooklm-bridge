import React, { useState } from 'react';
import { Lock, ShieldCheck, ArrowRight, BookOpen, AlertCircle, Smartphone } from 'lucide-react';
import { loginWithPassword } from '../api/client.js';

interface LockScreenProps {
  onAuthenticated: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ onAuthenticated }) => {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!password.trim() || loading) return;

    setLoading(true);
    setError(null);

    try {
      const userAgent = navigator.userAgent.includes('Mobile') ? 'Mobile Device' : 'Desktop Browser';
      await loginWithPassword(password.trim(), userAgent);
      onAuthenticated();
    } catch (err) {
      setError((err as Error).message || 'Invalid device passcode');
      setPassword('');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (error) setError(null);
    if (e.key === 'Enter' || e.keyCode === 13) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleKeypadClick = (digit: string) => {
    setError(null);
    if (password.length < 24) {
      setPassword((prev) => prev + digit);
    }
  };

  const handleBackspace = () => {
    setError(null);
    setPassword((prev) => prev.slice(0, -1));
  };

  return (
    <div className="min-h-screen bg-zinc-950 flex flex-col justify-center items-center p-4 selection:bg-zinc-800">
      <div className="w-full max-w-sm space-y-6">
        {/* Brand Icon & Heading */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-white mx-auto shadow-xl">
            <Lock className="w-5 h-5 text-zinc-300" />
          </div>
          <div>
            <div className="flex items-center justify-center gap-2">
              <span className="font-bold text-sm tracking-tight text-white">NOTEBOOKLM</span>
              <span className="text-zinc-500 text-xs">×</span>
              <span className="font-semibold text-sm tracking-tight text-zinc-300">WHATSAPP</span>
            </div>
            <h1 className="text-xl font-bold text-white tracking-tight mt-1">Device Verification</h1>
            <p className="text-xs text-zinc-400 mt-1">
              Enter device passcode to unlock access. This device will be permanently saved.
            </p>
          </div>
        </div>

        {/* Lock Card */}
        <div className="mono-card p-6 space-y-5 bg-zinc-900/50 backdrop-blur-xl border border-zinc-800 shadow-2xl">
          {error && (
            <div className="p-3 bg-rose-950/60 border border-rose-800 rounded-lg text-xs text-rose-300 flex items-center gap-2 animate-in fade-in duration-200">
              <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-mono uppercase text-zinc-400 mb-1.5">
                Passcode
              </label>
              <div className="relative">
                <input
                  type="password"
                  autoFocus
                  placeholder="Enter passcode..."
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError(null);
                  }}
                  onKeyDown={handleKeyDown}
                  onPaste={() => setError(null)}
                  className="w-full px-3.5 py-3 text-center text-base font-mono tracking-widest bg-zinc-950 border border-zinc-800 rounded-lg text-white placeholder:text-zinc-700 placeholder:tracking-normal focus:outline-none focus:border-zinc-500 transition-colors"
                />
              </div>
            </div>

            {/* Visual PIN Pad Buttons with minimum 44px touch targets for mobile accessibility */}
            <div className="grid grid-cols-3 gap-2.5 pt-1">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleKeypadClick(digit)}
                  aria-label={`Digit ${digit}`}
                  className="h-11 min-h-[44px] rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-base font-mono text-zinc-200 transition-all active:scale-95 flex items-center justify-center select-none"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={handleBackspace}
                aria-label="Delete digit"
                className="h-11 min-h-[44px] rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-mono text-zinc-400 transition-all active:scale-95 flex items-center justify-center select-none"
              >
                DEL
              </button>
              <button
                type="button"
                onClick={() => handleKeypadClick('0')}
                aria-label="Digit 0"
                className="h-11 min-h-[44px] rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-base font-mono text-zinc-200 transition-all active:scale-95 flex items-center justify-center select-none"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => handleSubmit()}
                disabled={loading || !password.trim()}
                aria-label="Submit passcode"
                className="h-11 min-h-[44px] rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-bold text-xs flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 select-none shadow-sm"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="submit"
              disabled={loading || !password.trim()}
              className="w-full py-3 px-4 min-h-[44px] bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs rounded-lg transition-all flex items-center justify-center gap-2 disabled:opacity-40 shadow-sm active:scale-[0.99]"
            >
              <span>{loading ? 'Authenticating Device...' : 'Unlock & Remember Device'}</span>
            </button>
          </form>

          <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-center gap-1.5 text-[11px] font-mono text-zinc-500">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Persistent Device Key Active</span>
          </div>
        </div>
      </div>
    </div>
  );
};

