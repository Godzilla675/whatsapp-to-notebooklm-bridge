import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  Layers,
  ListOrdered,
  UploadCloud,
  Terminal,
  Settings,
  ArrowUpRight,
  TrendingUp,
  Cpu,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FolderSync,
  Globe,
  Copy,
  Check,
} from 'lucide-react';
import { Header } from './components/Header.js';
import { WhatsAppLinkCard } from './components/WhatsAppLinkCard.js';
import { MappingTable } from './components/MappingTable.js';
import { UploadQueueTable } from './components/UploadQueueTable.js';
import { ManualUploadModal } from './components/ManualUploadModal.js';
import { SettingsModal } from './components/SettingsModal.js';
import { LogsViewer } from './components/LogsViewer.js';
import { LockScreen } from './components/LockScreen.js';

import { useWebSocket } from './hooks/useWebSocket.js';
import {
  checkAuth,
  logoutDevice,
  fetchStatus,
  fetchMappings,
  fetchWhatsAppGroups,
  fetchUploads,
} from './api/client.js';
import {
  SystemStatus,
  GroupMapping,
  WhatsAppGroup,
  UploadRecord,
} from '../../src/types.js';

export const App: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [activeTab, setActiveTabState] = useState<string>(() => {
    try {
      return localStorage.getItem('bridge_active_tab') || 'dashboard';
    } catch {
      return 'dashboard';
    }
  });

  const setActiveTab = (tab: string) => {
    setActiveTabState(tab);
    try {
      localStorage.setItem('bridge_active_tab', tab);
    } catch {
      // Ignore storage error
    }
  };

  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [mappings, setMappings] = useState<GroupMapping[]>([]);
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [uploads, setUploads] = useState<UploadRecord[]>([]);
  const [manualTarget, setManualTarget] = useState<{ id: string; name: string } | null>(null);
  const [copiedDashboardTunnel, setCopiedDashboardTunnel] = useState(false);

  // Authentication check on mount
  useEffect(() => {
    checkAuth().then((res) => {
      setIsAuthenticated(res.authenticated);
    });

    const handleUnauthorized = () => {
      setIsAuthenticated(false);
    };

    window.addEventListener('auth_unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth_unauthorized', handleUnauthorized);
  }, []);

  // Real-time WebSocket hook
  const handleWsEvent = useCallback((type: string, _data: unknown) => {
    if (type === 'upload_queued' || type === 'upload_completed' || type === 'upload_failed') {
      loadUploads();
    }
    if (type === 'whatsapp_groups') {
      loadGroups();
    }
  }, []);

  const { waStatus, qrCode, pairingCode, stats: wsStats } = useWebSocket(handleWsEvent);

  const loadStatus = async () => {
    try {
      const s = await fetchStatus();
      setStatus(s);
    } catch (err) {
      console.error('Failed to load status:', err);
    }
  };

  const loadMappings = async () => {
    try {
      const m = await fetchMappings();
      setMappings(m);
    } catch (err) {
      console.error('Failed to load mappings:', err);
    }
  };

  const loadGroups = async () => {
    try {
      const g = await fetchWhatsAppGroups();
      setGroups(g);
    } catch (err) {
      console.error('Failed to load groups:', err);
    }
  };

  const loadUploads = async () => {
    try {
      const u = await fetchUploads({ limit: 100 });
      setUploads(u.items);
    } catch (err) {
      console.error('Failed to load uploads:', err);
    }
  };

  const refreshAll = () => {
    loadStatus();
    loadMappings();
    loadGroups();
    loadUploads();
  };

  useEffect(() => {
    if (isAuthenticated) {
      refreshAll();
      const interval = setInterval(() => {
        loadStatus();
        loadUploads();
      }, 6000);
      return () => clearInterval(interval);
    }
  }, [isAuthenticated]);

  const handleLockDevice = async () => {
    await logoutDevice();
    setIsAuthenticated(false);
  };

  const handleOpenManualFromMapping = (notebookId: string, sourceName: string) => {
    setManualTarget({ id: notebookId, name: sourceName });
    setActiveTab('manual');
  };

  const handleCopyDashboardTunnel = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedDashboardTunnel(true);
    setTimeout(() => setCopiedDashboardTunnel(false), 2000);
  };

  // If auth is verifying, show minimal spinner
  if (isAuthenticated === null) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-zinc-700 border-t-zinc-200 rounded-full animate-spin"></div>
      </div>
    );
  }

  // If unauthenticated, show LockScreen
  if (!isAuthenticated) {
    return (
      <LockScreen
        onAuthenticated={() => {
          setIsAuthenticated(true);
        }}
      />
    );
  }

  const effectiveWaStatus = waStatus.state !== 'disconnected' ? waStatus : status?.whatsapp || waStatus;
  const isGoogleAuth = status?.notebookLM.authenticated ?? false;
  const publicTunnelUrl = status?.tunnel?.publicUrl || null;
  const effectiveStats = wsStats.totalProcessed > 0 ? wsStats : status?.queue || {
    queuedCount: 0,
    uploadingCount: 0,
    completedCount: 0,
    failedCount: 0,
    totalProcessed: 0,
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col selection:bg-zinc-800">
      {/* Top Navigation */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        waStatus={effectiveWaStatus}
        googleAuthenticated={isGoogleAuth}
        queuedCount={effectiveStats.queuedCount + effectiveStats.uploadingCount}
        publicTunnelUrl={publicTunnelUrl}
        onLockDevice={handleLockDevice}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* DASHBOARD TAB */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            {/* Public Tunnel Banner (if active) */}
            {publicTunnelUrl && (
              <div className="p-4 rounded-xl bg-sky-950/40 border border-sky-800/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-sky-900/60 border border-sky-700/60 flex items-center justify-center text-sky-300">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white">Public Remote Tunnel Active</span>
                      <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-sky-900/80 text-sky-300 border border-sky-700/80">
                        HTTPS
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Access your dashboard from any device worldwide: <span className="font-mono text-sky-300">{publicTunnelUrl}</span>
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => handleCopyDashboardTunnel(publicTunnelUrl)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-900/60 hover:bg-sky-800/80 text-sky-200 border border-sky-700/80 text-xs font-mono transition-colors flex-shrink-0"
                >
                  {copiedDashboardTunnel ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied Link</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Public Link</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* KPI Metric Cards Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="mono-card p-4 space-y-1">
                <div className="flex items-center justify-between text-zinc-400">
                  <span className="text-xs font-mono uppercase tracking-wider">Processed PDFs</span>
                  <FolderSync className="w-4 h-4 text-zinc-500" />
                </div>
                <div className="text-2xl font-bold font-mono text-white">
                  {effectiveStats.totalProcessed}
                </div>
                <div className="text-[11px] text-zinc-500">
                  Across {mappings.length} configured groups
                </div>
              </div>

              <div className="mono-card p-4 space-y-1">
                <div className="flex items-center justify-between text-zinc-400">
                  <span className="text-xs font-mono uppercase tracking-wider">In Queue / Syncing</span>
                  <TrendingUp className="w-4 h-4 text-sky-400" />
                </div>
                <div className="text-2xl font-bold font-mono text-sky-400">
                  {effectiveStats.queuedCount + effectiveStats.uploadingCount}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {effectiveStats.uploadingCount > 0 ? 'Active upload in progress' : 'Awaiting worker'}
                </div>
              </div>

              <div className="mono-card p-4 space-y-1">
                <div className="flex items-center justify-between text-zinc-400">
                  <span className="text-xs font-mono uppercase tracking-wider">Success Rate</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-bold font-mono text-emerald-400">
                  {effectiveStats.totalProcessed > 0
                    ? `${Math.round((effectiveStats.completedCount / effectiveStats.totalProcessed) * 100)}%`
                    : '100%'}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {effectiveStats.completedCount} successful syncs
                </div>
              </div>

              <div className="mono-card p-4 space-y-1">
                <div className="flex items-center justify-between text-zinc-400">
                  <span className="text-xs font-mono uppercase tracking-wider">Bridge Uptime</span>
                  <Clock className="w-4 h-4 text-zinc-500" />
                </div>
                <div className="text-2xl font-bold font-mono text-zinc-200">
                  {status ? `${Math.floor(status.system.uptime / 60)}m` : '0m'}
                </div>
                <div className="text-[11px] text-zinc-500">
                  RAM: {status?.system.memoryUsageMb ?? 0} MB
                </div>
              </div>
            </div>

            {/* WhatsApp Linked Device Card */}
            <WhatsAppLinkCard
              status={effectiveWaStatus}
              qrCode={qrCode}
              pairingCode={pairingCode}
              onRefresh={refreshAll}
            />

            {/* Quick Action Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Configured Mappings Snapshot */}
              <div className="mono-card p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-zinc-400" />
                    Active Group Mappings ({mappings.length})
                  </h3>
                  <button
                    onClick={() => setActiveTab('mappings')}
                    className="text-xs text-zinc-400 hover:text-white flex items-center gap-1 font-mono transition-colors"
                  >
                    <span>Manage</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {mappings.length === 0 ? (
                  <div className="p-6 bg-zinc-900/40 rounded-xl border border-zinc-800/80 text-center text-xs text-zinc-500 space-y-2">
                    <p>No WhatsApp group mappings configured.</p>
                    <button
                      onClick={() => setActiveTab('mappings')}
                      className="px-3 py-1 bg-zinc-800 text-zinc-200 rounded font-mono text-[11px] border border-zinc-700 hover:bg-zinc-700"
                    >
                      + Add Group Mapping
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {mappings.slice(0, 4).map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between p-3 rounded-lg bg-zinc-900/40 border border-zinc-800/60 text-xs"
                      >
                        <div>
                          <div className="font-medium text-white">{m.whatsapp_group_name}</div>
                          <div className="text-[11px] text-zinc-500 font-mono">
                            → {m.notebook_name}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                            m.is_active
                              ? 'bg-emerald-950 text-emerald-400 border-emerald-800'
                              : 'bg-zinc-900 text-zinc-500 border-zinc-800'
                          }`}
                        >
                          {m.is_active ? 'ON' : 'PAUSED'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Activity Snapshot */}
              <div className="mono-card p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <ListOrdered className="w-4 h-4 text-zinc-400" />
                    Recent Sync Activity
                  </h3>
                  <button
                    onClick={() => setActiveTab('queue')}
                    className="text-xs text-zinc-400 hover:text-white flex items-center gap-1 font-mono transition-colors"
                  >
                    <span>Full Queue</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {uploads.length === 0 ? (
                  <div className="p-6 bg-zinc-900/40 rounded-xl border border-zinc-800/80 text-center text-xs text-zinc-500">
                    No PDF uploads recorded yet. PDFs sent to mapped WhatsApp groups will appear here automatically.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {uploads.slice(0, 4).map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between p-3 rounded-lg bg-zinc-900/40 border border-zinc-800/60 text-xs"
                      >
                        <div className="truncate max-w-[200px]">
                          <div className="font-medium text-white truncate">{u.file_name}</div>
                          <div className="text-[11px] text-zinc-500 font-mono">
                            {u.source_group_name}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                            u.status === 'completed'
                              ? 'bg-emerald-950 text-emerald-400 border-emerald-800'
                              : u.status === 'uploading'
                              ? 'bg-sky-950 text-sky-400 border-sky-800'
                              : u.status === 'failed'
                              ? 'bg-rose-950 text-rose-400 border-rose-800'
                              : 'bg-amber-950 text-amber-400 border-amber-800'
                          }`}
                        >
                          {u.status.toUpperCase()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* GROUP MAPPINGS TAB */}
        {activeTab === 'mappings' && (
          <MappingTable
            mappings={mappings}
            groups={groups}
            onRefresh={refreshAll}
            onOpenManualUpload={handleOpenManualFromMapping}
          />
        )}

        {/* UPLOAD QUEUE TAB */}
        {activeTab === 'queue' && (
          <UploadQueueTable uploads={uploads} onRefresh={refreshAll} />
        )}

        {/* MANUAL TESTER TAB */}
        {activeTab === 'manual' && (
          <ManualUploadModal
            mappings={mappings}
            initialNotebookId={manualTarget?.id}
            initialSourceName={manualTarget?.name}
            onSuccess={refreshAll}
          />
        )}

        {/* TERMINAL LOGS TAB */}
        {activeTab === 'logs' && <LogsViewer />}

        {/* SETTINGS TAB */}
        {activeTab === 'settings' && <SettingsModal onSaved={refreshAll} />}
      </main>

      {/* Sleek Footer */}
      <footer className="border-t border-zinc-800/60 py-4 bg-zinc-950 text-center text-xs text-zinc-500 font-mono">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>WhatsApp Linked Device × Google NotebookLM Auto PDF Bridge</span>
          <span className="text-zinc-600">Oracle Cloud VM Ready • Device Passcode Protected • Cloudflare Tunnel</span>
        </div>
      </footer>
    </div>
  );
};
