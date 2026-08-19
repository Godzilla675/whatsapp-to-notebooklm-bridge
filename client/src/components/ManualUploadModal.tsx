import React, { useState } from 'react';
import { UploadCloud, FileText, CheckCircle2, AlertCircle, RotateCw } from 'lucide-react';
import { GroupMapping } from '../../../src/types.js';
import { manualUploadPdf } from '../api/client.js';

interface ManualUploadModalProps {
  mappings: GroupMapping[];
  initialNotebookId?: string;
  initialSourceName?: string;
  onSuccess: () => void;
}

export const ManualUploadModal: React.FC<ManualUploadModalProps> = ({
  mappings,
  initialNotebookId = '',
  initialSourceName = '',
  onSuccess,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [notebookId, setNotebookId] = useState(initialNotebookId || (mappings[0]?.notebook_id ?? ''));
  const [sourceName, setSourceName] = useState(initialSourceName || 'Manual Test Upload');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        setError('Only PDF files are supported.');
        return;
      }
      setSelectedFile(file);
      setError(null);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        setError('Only PDF files are supported.');
        return;
      }
      setSelectedFile(file);
      setError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please select a PDF file to upload.');
      return;
    }
    if (!notebookId.trim()) {
      setError('Notebook ID is required.');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      await manualUploadPdf(selectedFile, notebookId.trim(), sourceName);
      setSuccess(`Queued "${selectedFile.name}" for NotebookLM synchronization.`);
      setSelectedFile(null);
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mono-card p-6 max-w-2xl mx-auto space-y-6">
      <div>
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <UploadCloud className="w-4 h-4 text-zinc-400" />
          Direct Manual PDF Tester
        </h2>
        <p className="text-xs text-zinc-400 mt-1">
          Upload any PDF directly to a NotebookLM notebook to verify end-to-end authentication and ingestion without waiting for a WhatsApp message.
        </p>
      </div>

      {success && (
        <div className="p-3.5 bg-emerald-950/60 border border-emerald-800 rounded-lg text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-rose-950/60 border border-rose-800 rounded-lg text-xs text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {/* Drag and drop zone */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="border-2 border-dashed border-zinc-800 hover:border-zinc-700 bg-zinc-900/40 rounded-xl p-8 text-center transition-colors cursor-pointer relative"
        >
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
          />
          <div className="flex flex-col items-center gap-2">
            <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400">
              <UploadCloud className="w-6 h-6" />
            </div>
            {selectedFile ? (
              <div className="text-zinc-200">
                <div className="font-semibold flex items-center gap-1.5 justify-center">
                  <FileText className="w-3.5 h-3.5 text-zinc-400" />
                  {selectedFile.name}
                </div>
                <div className="text-[11px] text-zinc-500 font-mono mt-0.5">
                  {(selectedFile.size / 1024).toFixed(1)} KB
                </div>
              </div>
            ) : (
              <div>
                <span className="font-medium text-zinc-200">Click to browse or drag and drop</span>
                <p className="text-[11px] text-zinc-500 mt-0.5">PDF documents up to 100MB</p>
              </div>
            )}
          </div>
        </div>

        {/* Target Notebook Selector */}
        <div>
          <label className="block font-medium text-zinc-300 mb-1.5">Target Notebook</label>
          {mappings.length > 0 ? (
            <div className="space-y-2">
              <select
                value={notebookId}
                onChange={(e) => setNotebookId(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-zinc-500"
              >
                {mappings.map((m) => (
                  <option key={m.id} value={m.notebook_id}>
                    {m.notebook_name} ({m.notebook_id})
                  </option>
                ))}
              </select>
              <div className="text-[11px] text-zinc-500">
                Or enter custom Notebook ID below:
              </div>
            </div>
          ) : null}

          <input
            type="text"
            placeholder="Notebook ID e.g. 427a14ec-22fa-48bd-bb2c-473d09a80b62"
            value={notebookId}
            onChange={(e) => {
              let val = e.target.value.trim();
              if (val.includes('notebooklm.google.com/notebook/')) {
                val = val.split('/notebook/')[1]?.split('?')[0] || val;
              }
              setNotebookId(val);
            }}
            className="w-full mt-2 px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
          />
        </div>

        <div>
          <label className="block font-medium text-zinc-300 mb-1.5">Source Label</label>
          <input
            type="text"
            placeholder="e.g. Manual Test Run"
            value={sourceName}
            onChange={(e) => setSourceName(e.target.value)}
            className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
          />
        </div>

        <button
          type="submit"
          disabled={loading || !selectedFile || !notebookId.trim()}
          className="w-full py-2.5 px-4 bg-zinc-100 hover:bg-white text-zinc-950 font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {loading ? (
            <>
              <RotateCw className="w-4 h-4 animate-spin" />
              <span>Queueing & Dispatching to NotebookLM...</span>
            </>
          ) : (
            <>
              <UploadCloud className="w-4 h-4" />
              <span>Upload PDF to NotebookLM</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
};
