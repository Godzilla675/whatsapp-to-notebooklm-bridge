import React, { useState } from 'react';
import {
  Smartphone,
  BookOpen,
  Layers,
  ListOrdered,
  UploadCloud,
  Terminal,
  Settings,
  Activity,
  CheckCircle2,
  AlertCircle,
  QrCode,
  Globe,
  Lock,
  Copy,
  Check,
} from 'lucide-react';
import { WhatsAppStatus } from '../../../src/types.js';

interface HeaderProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  waStatus: WhatsAppStatus;
  googleAuthenticated: boolean;
  queuedCount: number;
  publicTunnelUrl?: string | null;
  onLockDevice?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  waStatus,
  googleAuthenticated,
  queuedCount,
  publicTunnelUrl,
  onLockDevice,
}) => {
  const [copiedTunnel, setCopiedTunnel] = useState(false);

  const handleCopyTunnel = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedTunnel(true);
    setTimeout(() => setCopiedTunnel(false), 2000);
  };

  const getWaBadge = () => {
    switch (waStatus.state) {
      case 'connected':
        return (
          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-emerald-950/80 text-emerald-400 border border-emerald-800/60">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
            WA: Online ({waStatus.user?.phone || 'Linked'})
          </span>
        );
      case 'qr_ready':
        return (
          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-amber-950/80 text-amber-400 border border-amber-800/60">
            <QrCode className="w-3.5 h-3.5" />
            WA: Scan QR
          </span>
        );
      case 'pairing_code_ready':
        return (
          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-amber-950/80 text-amber-400 border border-amber-800/60">
            <Smartphone className="w-3.5 h-3.5" />
            WA: Enter Code
          </span>
        );
      case 'connecting':
        return (
          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-sky-950/80 text-sky-400 border border-sky-800/60">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-ping"></span>
            WA: Connecting...
          </span>
        );
      default:
        return (
          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-zinc-900 text-zinc-400 border border-zinc-800">
            <span className="w-1.5 h-1.5 rounded-full bg-zinc-500"></span>
            WA: Offline
          </span>
        );
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: Activity },
    { id: 'mappings', label: 'Group Mappings', icon: Layers },
    {
      id: 'queue',
      label: 'Upload Queue',
      icon: ListOrdered,
      badge: queuedCount > 0 ? queuedCount : undefined,
    },
    { id: 'manual', label: 'Manual Tester', icon: UploadCloud },
    { id: 'logs', label: 'Terminal Logs', icon: Terminal },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <header className="border-b border-zinc-800 bg-zinc-950/80 backdrop-blur-md sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo & Brand */}
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-700 flex items-center justify-center text-white">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm tracking-tight text-white">NOTEBOOKLM</span>
                <span className="text-zinc-500 text-xs">×</span>
                <span className="font-semibold text-sm tracking-tight text-zinc-300">WHATSAPP</span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase bg-zinc-900 text-zinc-400 border border-zinc-800">
                  Bridge
                </span>
              </div>
            </div>
          </div>

          {/* Nav Tabs */}
          <nav className="hidden md:flex items-center space-x-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                    isActive
                      ? 'bg-zinc-800 text-white shadow-sm border border-zinc-700'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-zinc-700 text-zinc-200">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Status Indicators & Tunnel Pill */}
          <div className="flex items-center gap-2.5">
            {/* Public Tunnel Pill */}
            {publicTunnelUrl && (
              <button
                onClick={() => handleCopyTunnel(publicTunnelUrl)}
                title="Click to copy public remote URL"
                className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-sky-950/80 text-sky-300 border border-sky-800/80 hover:bg-sky-900/40 transition-colors"
              >
                <Globe className="w-3.5 h-3.5 text-sky-400" />
                <span>Remote URL</span>
                {copiedTunnel ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3 text-sky-400" />
                )}
              </button>
            )}

            {getWaBadge()}

            {googleAuthenticated ? (
              <span className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-emerald-950/80 text-emerald-400 border border-emerald-800/60">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Google: Ready
              </span>
            ) : (
              <button
                onClick={() => setActiveTab('settings')}
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-amber-950/80 text-amber-400 border border-amber-800/60 hover:bg-amber-900/40 transition-colors"
              >
                <AlertCircle className="w-3.5 h-3.5" />
                Google: Setup
              </button>
            )}

            {onLockDevice && (
              <button
                onClick={onLockDevice}
                title="Lock Device / Sign out"
                className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Mobile Navigation Row */}
        <div className="flex md:hidden overflow-x-auto py-2 border-t border-zinc-800/60 space-x-1 no-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  isActive
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
};
