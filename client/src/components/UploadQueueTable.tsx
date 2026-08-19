import React, { useState } from 'react';
import {
  FileText,
  Clock,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  Search,
  ExternalLink,
  Users,
  Download,
  Eye,
} from 'lucide-react';
import { UploadRecord, UploadStatus } from '../../../src/types.js';
import { retryUpload } from '../api/client.js';

interface UploadQueueTableProps {
  uploads: UploadRecord[];
  onRefresh: () => void;
}

export const UploadQueueTable: React.FC<UploadQueueTableProps> = ({ uploads, onRefresh }) => {
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [retryingId, setRetryingId] = useState<number | null>(null);

  const handleRetry = async (id: number) => {
    setRetryingId(id);
    try {
      await retryUpload(id);
      onRefresh();
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setRetryingId(null);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const getStatusBadge = (status: UploadStatus, error?: string | null, attempts?: number) => {
    switch (status) {
      case 'completed':
        return (
          <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-950/80 text-emerald-400 border border-emerald-800/60">
            <CheckCircle2 className="w-3 h-3" />
            COMPLETED
          </span>
        );
      case 'uploading':
        return (
          <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-sky-950/80 text-sky-400 border border-sky-800/60">
            <RotateCw className="w-3 h-3 animate-spin" />
            SYNCING
          </span>
        );
      case 'queued':
        return (
          <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-amber-950/80 text-amber-400 border border-amber-800/60">
            <Clock className="w-3 h-3" />
            QUEUED {attempts && attempts > 0 ? `(#${attempts + 1})` : ''}
          </span>
        );
      case 'failed':
        return (
          <span
            title={error || 'Upload failed'}
            className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-rose-950/80 text-rose-400 border border-rose-800/60 cursor-help"
          >
            <AlertTriangle className="w-3 h-3" />
            FAILED ({attempts || 1} att)
          </span>
        );
    }
  };

  const filteredUploads = uploads.filter((u) => {
    const matchesFilter = filterStatus === 'all' || u.status === filterStatus;
    const matchesSearch =
      u.file_name.toLowerCase().includes(search.toLowerCase()) ||
      u.source_group_name.toLowerCase().includes(search.toLowerCase()) ||
      u.target_notebook_id.toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  return (
    <div className="space-y-4">
      {/* Header & Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-zinc-400" />
            Upload Activity & Processing Queue
          </h2>
          <p className="text-xs text-zinc-400">
            Real-time feed of intercepted PDF documents and Google NotebookLM synchronization status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filter Tabs */}
          <div className="flex items-center bg-zinc-900 border border-zinc-800 p-0.5 rounded-lg text-xs font-medium">
            {['all', 'queued', 'uploading', 'completed', 'failed'].map((st) => (
              <button
                key={st}
                onClick={() => setFilterStatus(st)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono uppercase transition-all ${
                  filterStatus === st
                    ? 'bg-zinc-800 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filter file / group..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-zinc-900 border border-zinc-800 rounded-lg text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 w-44"
            />
          </div>
        </div>
      </div>

      {/* Datatable */}
      <div className="mono-card overflow-hidden">
        {filteredUploads.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500 space-y-2">
            <FileText className="w-8 h-8 mx-auto text-zinc-700" />
            <div>No PDF upload jobs match current filter.</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-900/60 border-b border-zinc-800 text-zinc-400 font-mono text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3">Source WhatsApp Group</th>
                  <th className="px-4 py-3">Target Notebook</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {filteredUploads.map((record) => (
                  <tr key={record.id} className="hover:bg-zinc-900/40 transition-colors">
                    <td className="px-4 py-3.5">
                      {getStatusBadge(record.status, record.error_message, record.attempts)}
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400">
                          <FileText className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <div className="font-semibold text-white max-w-xs truncate" title={record.file_name}>
                            {record.file_name}
                          </div>
                          <div className="font-mono text-[10px] text-zinc-500">
                            {formatFileSize(record.file_size)} • Hash: {record.file_hash.substring(0, 8)}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5 text-zinc-300">
                        <Users className="w-3.5 h-3.5 text-zinc-500" />
                        <span>{record.source_group_name}</span>
                      </div>
                      {record.sender_name && (
                        <div className="text-[10px] text-zinc-500 font-mono">
                          Sender: {record.sender_name}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      <a
                        href={`https://notebooklm.google.com/notebook/${record.target_notebook_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-zinc-400 hover:text-zinc-200 flex items-center gap-1 transition-colors text-[11px]"
                      >
                        <span className="max-w-[140px] truncate">{record.target_notebook_id}</span>
                        <ExternalLink className="w-2.5 h-2.5 flex-shrink-0" />
                      </a>
                    </td>

                    <td className="px-4 py-3.5 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                      {new Date(record.created_at).toLocaleTimeString()}
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Download / View PDF */}
                        <a
                          href={`/api/uploads/file/${record.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Download / View Cached PDF"
                          className="p-1.5 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </a>

                        {/* Retry action */}
                        {(record.status === 'failed' || record.status === 'queued') && (
                          <button
                            onClick={() => handleRetry(record.id)}
                            disabled={retryingId === record.id}
                            title="Retry Upload"
                            className="flex items-center gap-1 px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 text-[11px] font-mono transition-colors"
                          >
                            <RotateCw className={`w-3 h-3 ${retryingId === record.id ? 'animate-spin' : ''}`} />
                            <span>Retry</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
