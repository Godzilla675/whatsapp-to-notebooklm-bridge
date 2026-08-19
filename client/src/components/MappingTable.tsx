import React, { useState } from 'react';
import {
  Layers,
  Plus,
  Trash2,
  Edit2,
  ExternalLink,
  Check,
  X,
  Filter,
  Users,
  Search,
  Upload,
} from 'lucide-react';
import { GroupMapping, WhatsAppGroup } from '../../../src/types.js';
import { createMapping, updateMapping, deleteMapping } from '../api/client.js';

interface MappingTableProps {
  mappings: GroupMapping[];
  groups: WhatsAppGroup[];
  onRefresh: () => void;
  onOpenManualUpload?: (notebookId: string, sourceName: string) => void;
}

export const MappingTable: React.FC<MappingTableProps> = ({
  mappings,
  groups,
  onRefresh,
  onOpenManualUpload,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [search, setSearch] = useState('');

  // Modal Form State
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [customGroupName, setCustomGroupName] = useState('');
  const [notebookId, setNotebookId] = useState('');
  const [notebookName, setNotebookName] = useState('');
  const [autoUpload, setAutoUpload] = useState(true);
  const [filenameFilter, setFilenameFilter] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const openCreateModal = () => {
    setEditingId(null);
    setSelectedGroupId(groups[0]?.id || '');
    setCustomGroupName(groups[0]?.name || '');
    setNotebookId('');
    setNotebookName('');
    setAutoUpload(true);
    setFilenameFilter('');
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (mapping: GroupMapping) => {
    setEditingId(mapping.id);
    setSelectedGroupId(mapping.whatsapp_group_id);
    setCustomGroupName(mapping.whatsapp_group_name);
    setNotebookId(mapping.notebook_id);
    setNotebookName(mapping.notebook_name);
    setAutoUpload(mapping.auto_upload === 1);
    setFilenameFilter(mapping.filename_filter || '');
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroupId.trim() || !notebookId.trim()) {
      setFormError('WhatsApp Group and Notebook ID are required.');
      return;
    }

    setLoading(true);
    setFormError(null);

    try {
      const selectedGroup = groups.find((g) => g.id === selectedGroupId);
      const groupName = customGroupName || selectedGroup?.name || selectedGroupId;

      if (editingId) {
        await updateMapping(editingId, {
          whatsapp_group_id: selectedGroupId,
          whatsapp_group_name: groupName,
          notebook_id: notebookId.trim(),
          notebook_name: notebookName.trim() || 'NotebookLM Notebook',
          auto_upload: autoUpload ? 1 : 0,
          filename_filter: filenameFilter.trim() || null,
        });
      } else {
        await createMapping({
          whatsapp_group_id: selectedGroupId,
          whatsapp_group_name: groupName,
          notebook_id: notebookId.trim(),
          notebook_name: notebookName.trim() || 'NotebookLM Notebook',
          auto_upload: autoUpload ? 1 : 0,
          filename_filter: filenameFilter.trim() || undefined,
        });
      }

      setIsModalOpen(false);
      onRefresh();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to remove this group mapping?')) return;
    try {
      await deleteMapping(id);
      onRefresh();
    } catch (err) {
      alert((err as Error).message);
    }
  };

  const handleToggleActive = async (mapping: GroupMapping) => {
    try {
      await updateMapping(mapping.id, {
        is_active: mapping.is_active ? 0 : 1,
      });
      onRefresh();
    } catch (err) {
      console.error(err);
    }
  };

  const filteredMappings = mappings.filter(
    (m) =>
      m.whatsapp_group_name.toLowerCase().includes(search.toLowerCase()) ||
      m.notebook_name.toLowerCase().includes(search.toLowerCase()) ||
      m.notebook_id.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4">
      {/* Top Header & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-zinc-400" />
            Group <span className="text-zinc-500">↔</span> NotebookLM Mappings
          </h2>
          <p className="text-xs text-zinc-400">
            Define which WhatsApp group routes PDFs into which Google NotebookLM notebook.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search mappings..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-zinc-900 border border-zinc-800 rounded-lg text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 w-48"
            />
          </div>

          <button
            onClick={openCreateModal}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs rounded-lg transition-colors shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Mapping</span>
          </button>
        </div>
      </div>

      {/* Mappings Table */}
      <div className="mono-card overflow-hidden">
        {filteredMappings.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-10 h-10 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-500 flex items-center justify-center mx-auto">
              <Layers className="w-5 h-5" />
            </div>
            <div className="text-xs text-zinc-400">
              {search ? 'No mappings found matching query.' : 'No group mappings configured yet.'}
            </div>
            <button
              onClick={openCreateModal}
              className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-mono rounded-md border border-zinc-700 transition-colors"
            >
              + Create First Mapping
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-900/60 border-b border-zinc-800 text-zinc-400 font-mono text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">WhatsApp Group</th>
                  <th className="px-4 py-3">NotebookLM Notebook</th>
                  <th className="px-4 py-3">Filter / Rules</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {filteredMappings.map((mapping) => (
                  <tr key={mapping.id} className="hover:bg-zinc-900/40 transition-colors">
                    <td className="px-4 py-3.5">
                      <button
                        onClick={() => handleToggleActive(mapping)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                          mapping.is_active
                            ? 'bg-emerald-950/80 text-emerald-300 border-emerald-800/80'
                            : 'bg-zinc-900 text-zinc-500 border-zinc-800'
                        }`}
                      >
                        {mapping.is_active ? 'ACTIVE' : 'PAUSED'}
                      </button>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-zinc-500 flex-shrink-0" />
                        <div>
                          <div className="font-semibold text-white">{mapping.whatsapp_group_name}</div>
                          <div className="font-mono text-[10px] text-zinc-500">{mapping.whatsapp_group_id}</div>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <div>
                          <div className="font-medium text-zinc-200">{mapping.notebook_name}</div>
                          <a
                            href={`https://notebooklm.google.com/notebook/${mapping.notebook_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-[10px] text-zinc-400 hover:text-zinc-200 flex items-center gap-1 transition-colors"
                          >
                            <span>{mapping.notebook_id}</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 font-mono text-[11px] text-zinc-400">
                      {mapping.filename_filter ? (
                        <span className="flex items-center gap-1 text-zinc-300 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800 w-fit">
                          <Filter className="w-3 h-3 text-zinc-500" />
                          {mapping.filename_filter}
                        </span>
                      ) : (
                        <span className="text-zinc-600">All PDFs (*.pdf)</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {onOpenManualUpload && (
                          <button
                            title="Test Upload to this Notebook"
                            onClick={() => onOpenManualUpload(mapping.notebook_id, mapping.whatsapp_group_name)}
                            className="p-1.5 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
                          >
                            <Upload className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          title="Edit Mapping"
                          onClick={() => openEditModal(mapping)}
                          className="p-1.5 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          title="Delete Mapping"
                          onClick={() => handleDelete(mapping.id)}
                          className="p-1.5 rounded text-zinc-400 hover:text-rose-400 hover:bg-rose-950/40 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Dialog */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="mono-card w-full max-w-lg p-6 bg-zinc-950 border border-zinc-800 shadow-2xl relative">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
              <h3 className="text-sm font-semibold text-white">
                {editingId ? 'Edit Group Mapping' : 'Create New Group Mapping'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-zinc-500 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-xs">
              {formError && (
                <div className="p-3 bg-rose-950/50 border border-rose-800 rounded-lg text-rose-300">
                  {formError}
                </div>
              )}

              {/* Group Selector */}
              <div>
                <label className="block font-medium text-zinc-300 mb-1">
                  Target WhatsApp Group
                </label>
                {groups.length > 0 ? (
                  <select
                    value={selectedGroupId}
                    onChange={(e) => {
                      setSelectedGroupId(e.target.value);
                      const g = groups.find((grp) => grp.id === e.target.value);
                      if (g) setCustomGroupName(g.name);
                    }}
                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-zinc-500"
                  >
                    <option value="">-- Select Synced Group --</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.id})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder="120363028392819283@g.us"
                    value={selectedGroupId}
                    onChange={(e) => setSelectedGroupId(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                  />
                )}
                <p className="text-[11px] text-zinc-500 mt-1">
                  {groups.length > 0
                    ? `${groups.length} synced groups available from your connected WhatsApp.`
                    : 'Enter the WhatsApp group JID (e.g. 120363...45@g.us).'}
                </p>
              </div>

              {/* Group Custom Name */}
              <div>
                <label className="block font-medium text-zinc-300 mb-1">Group Alias / Label</label>
                <input
                  type="text"
                  placeholder="e.g. CS 101 Lecture Notes"
                  value={customGroupName}
                  onChange={(e) => setCustomGroupName(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
              </div>

              {/* Notebook ID */}
              <div>
                <label className="block font-medium text-zinc-300 mb-1">
                  NotebookLM Notebook ID (or URL)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 427a14ec-22fa-48bd-bb2c-473d09a80b62"
                  value={notebookId}
                  onChange={(e) => {
                    let val = e.target.value.trim();
                    if (val.includes('notebooklm.google.com/notebook/')) {
                      val = val.split('/notebook/')[1]?.split('?')[0] || val;
                    }
                    setNotebookId(val);
                  }}
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
                <p className="text-[11px] text-zinc-500 mt-1">
                  Find this in your browser URL: <code>notebooklm.google.com/notebook/[ID]</code>
                </p>
              </div>

              {/* Notebook Label */}
              <div>
                <label className="block font-medium text-zinc-300 mb-1">Notebook Name</label>
                <input
                  type="text"
                  placeholder="e.g. Biology Research Knowledge Base"
                  value={notebookName}
                  onChange={(e) => setNotebookName(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
              </div>

              {/* Regex Filename Filter */}
              <div>
                <label className="block font-medium text-zinc-300 mb-1">
                  Optional Filename Regex Filter
                </label>
                <input
                  type="text"
                  placeholder="e.g. Exam_.*\.pdf or Chapter.*"
                  value={filenameFilter}
                  onChange={(e) => setFilenameFilter(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
                <p className="text-[11px] text-zinc-500 mt-1">
                  Leave blank to automatically upload all incoming PDF documents.
                </p>
              </div>

              {/* Auto Upload Checkbox */}
              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="autoUploadToggle"
                  checked={autoUpload}
                  onChange={(e) => setAutoUpload(e.target.checked)}
                  className="w-4 h-4 rounded bg-zinc-900 border-zinc-700 text-zinc-100 focus:ring-0"
                />
                <label htmlFor="autoUploadToggle" className="text-zinc-200 cursor-pointer">
                  Enable automatic PDF uploads as soon as received
                </label>
              </div>

              <div className="pt-4 border-t border-zinc-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-medium transition-colors disabled:opacity-50"
                >
                  {loading ? 'Saving...' : editingId ? 'Update Mapping' : 'Create Mapping'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
