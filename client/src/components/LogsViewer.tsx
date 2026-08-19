import React, { useState, useEffect } from 'react';
import { Terminal, Trash2, RefreshCw, Filter } from 'lucide-react';
import { SystemLog } from '../../../src/types.js';
import { fetchLogs, clearLogs } from '../api/client.js';

export const LogsViewer: React.FC = () => {
  const [logs, setLogs] = useState<SystemLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterLevel, setFilterLevel] = useState<string>('all');
  const [filterCat, setFilterCat] = useState<string>('all');

  const loadLogs = async () => {
    setLoading(true);
    try {
      const data = await fetchLogs(200);
      setLogs(data);
    } catch (err) {
      console.error('Failed to fetch logs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
    const interval = setInterval(loadLogs, 4000);
    return () => clearInterval(interval);
  }, []);

  const handleClear = async () => {
    if (!confirm('Clear all audit logs?')) return;
    try {
      await clearLogs();
      setLogs([]);
    } catch (err) {
      console.error(err);
    }
  };

  const filteredLogs = logs.filter((log) => {
    const matchesLevel = filterLevel === 'all' || log.level === filterLevel;
    const matchesCat = filterCat === 'all' || log.category === filterCat;
    return matchesLevel && matchesCat;
  });

  const getLevelColor = (level: string) => {
    switch (level) {
      case 'error':
        return 'text-rose-400 font-bold';
      case 'warn':
        return 'text-amber-400';
      case 'info':
        return 'text-emerald-400';
      default:
        return 'text-zinc-500';
    }
  };

  return (
    <div className="mono-card p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Terminal className="w-4 h-4 text-zinc-400" />
            System & Bridge Daemon Logs
          </h2>
          <p className="text-xs text-zinc-400">
            Real-time audit log of WhatsApp events, PDF interceptions, and NotebookLM sync executions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Level Filter */}
          <select
            value={filterLevel}
            onChange={(e) => setFilterLevel(e.target.value)}
            className="px-2.5 py-1 text-xs bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-300 font-mono focus:outline-none"
          >
            <option value="all">Level: All</option>
            <option value="info">Info</option>
            <option value="warn">Warn</option>
            <option value="error">Error</option>
          </select>

          {/* Category Filter */}
          <select
            value={filterCat}
            onChange={(e) => setFilterCat(e.target.value)}
            className="px-2.5 py-1 text-xs bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-300 font-mono focus:outline-none"
          >
            <option value="all">Category: All</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="notebooklm">NotebookLM</option>
            <option value="bridge">Bridge</option>
            <option value="system">System</option>
          </select>

          <button
            onClick={loadLogs}
            disabled={loading}
            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 transition-colors"
            title="Refresh Logs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={handleClear}
            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-rose-950/50 text-zinc-400 hover:text-rose-400 border border-zinc-800 transition-colors"
            title="Clear Logs"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Terminal View Container */}
      <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 font-mono text-[11px] h-96 overflow-y-auto space-y-1.5 select-text">
        {filteredLogs.length === 0 ? (
          <div className="text-zinc-600 text-center py-20">No log entries available.</div>
        ) : (
          filteredLogs.map((log) => (
            <div key={log.id} className="flex items-start gap-2 hover:bg-zinc-900/50 px-1 py-0.5 rounded">
              <span className="text-zinc-600 whitespace-nowrap">
                [{new Date(log.timestamp).toLocaleTimeString()}]
              </span>
              <span className={`uppercase text-[10px] w-12 flex-shrink-0 ${getLevelColor(log.level)}`}>
                {log.level}
              </span>
              <span className="text-zinc-400 bg-zinc-900 px-1.5 py-0.2 rounded text-[10px] border border-zinc-800 flex-shrink-0">
                {log.category}
              </span>
              <span className="text-zinc-200 break-all">{log.message}</span>
              {log.details && (
                <span className="text-zinc-500 text-[10px]">({log.details})</span>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
