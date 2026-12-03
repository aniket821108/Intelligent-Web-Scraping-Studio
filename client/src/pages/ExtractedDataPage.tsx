import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Columns3, Download, ExternalLink, Search, Trash2, X } from 'lucide-react';
import { api, getApiErrorMessage } from '@/services/api';
import { formatDateTime } from '@/utils/cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/controls';
import { Input, Label, Textarea } from '@/components/ui/input';

interface ExtractedRecord {
  _id: string;
  title?: string;
  contentType?: string;
  originalTitle?: string;
  description?: string;
  releaseYear?: number;
  genres?: string[];
  language?: string;
  country?: string;
  rating?: number;
  duration?: string;
  director?: string[];
  cast?: string[];
  posterUrl?: string;
  thumbnailUrl?: string;
  seasons?: number;
  sourceUrl: string;
  sourceDomain: string;
  extractionMethod: string;
  extractedAt: string;
  metadata?: Record<string, unknown>;
}

const ALL_COLUMNS = [
  { key: 'poster', label: 'Poster' },
  { key: 'title', label: 'Title' },
  { key: 'contentType', label: 'Type' },
  { key: 'releaseYear', label: 'Year' },
  { key: 'genres', label: 'Genre' },
  { key: 'language', label: 'Language' },
  { key: 'rating', label: 'Rating' },
  { key: 'source', label: 'Source' },
] as const;

export default function ExtractedDataPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [projectId, setProjectId] = useState('');
  const [contentType, setContentType] = useState('');
  const [sortBy, setSortBy] = useState('extractedAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [visibleCols, setVisibleCols] = useState<string[]>(
    ALL_COLUMNS.map((c) => c.key),
  );
  const [showColPicker, setShowColPicker] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeRecord, setActiveRecord] = useState<ExtractedRecord | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    contentType: string;
    description: string;
    language: string;
  }>({ title: '', contentType: '', description: '', language: '' });
  const [feedback, setFeedback] = useState('');

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: async () => {
      const { data } = await api.get('/projects');
      return data.projects as Array<{ _id: string; name: string }>;
    },
  });

  const recordsQuery = useQuery({
    queryKey: ['records', search, projectId, contentType, sortBy, sortOrder, page],
    queryFn: async () => {
      const { data } = await api.get('/records', {
        params: {
          search: search || undefined,
          projectId: projectId || undefined,
          contentType: contentType || undefined,
          sortBy,
          sortOrder,
          page,
          limit: 20,
        },
      });
      return data as {
        records: ExtractedRecord[];
        total: number;
        page: number;
        totalPages: number;
      };
    },
  });

  const openDetail = (rec: ExtractedRecord) => {
    setActiveRecord(rec);
    setEditDraft({
      title: rec.title ?? '',
      contentType: rec.contentType ?? '',
      description: rec.description ?? '',
      language: rec.language ?? '',
    });
    setFeedback('');
  };

  const handleSaveRecord = async () => {
    if (!activeRecord) return;
    try {
      const { data } = await api.patch(`/records/${activeRecord._id}`, {
        title: editDraft.title || undefined,
        contentType: editDraft.contentType || undefined,
        description: editDraft.description || undefined,
        language: editDraft.language || undefined,
      });
      setActiveRecord(data.record);
      setFeedback('Metadata updated.');
      queryClient.invalidateQueries({ queryKey: ['records'] });
    } catch (err) {
      setFeedback(getApiErrorMessage(err));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    await api.delete('/records', { data: { recordIds: selectedIds } });
    setSelectedIds([]);
    queryClient.invalidateQueries({ queryKey: ['records'] });
  };

  const handleExportSelected = async (format: 'csv' | 'xlsx') => {
    const scope = selectedIds.length > 0 ? 'selected' : 'filtered';
    const { data } = await api.post('/exports', {
      format,
      scope,
      recordIds: selectedIds.length > 0 ? selectedIds : undefined,
      filters: {
        search: search || undefined,
        projectId: projectId || undefined,
        contentType: contentType || undefined,
      },
    });
    const res = await api.get(`/exports/${data.exportEntry._id}/download`, {
      responseType: 'blob',
    });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = data.exportEntry.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Extracted Data</h1>
          <p className="text-sm text-zinc-400">
            Search, filter, inspect, edit permitted catalogue metadata, and export records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowColPicker(!showColPicker)}>
            <Columns3 className="h-3.5 w-3.5" />
            Columns
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExportSelected('csv')}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button size="sm" onClick={() => handleExportSelected('xlsx')}>
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </Button>
          {selectedIds.length > 0 && (
            <Button variant="destructive" size="sm" onClick={handleBulkDelete}>
              <Trash2 className="h-3.5 w-3.5" />
              Delete ({selectedIds.length})
            </Button>
          )}
        </div>
      </div>

      {showColPicker && (
        <Card>
          <CardContent className="p-3 flex flex-wrap gap-3">
            {ALL_COLUMNS.map((col) => (
              <label key={col.key} className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={visibleCols.includes(col.key)}
                  onChange={(e) =>
                    setVisibleCols((prev) =>
                      e.target.checked ? [...prev, col.key] : prev.filter((k) => k !== col.key),
                    )
                  }
                />
                {col.label}
              </label>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <CardTitle className="text-sm">
            Catalogue Records ({recordsQuery.data?.total ?? 0})
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-zinc-500" />
              <Input
                className="pl-8 w-52"
                placeholder="Search title, genre..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <Select
              className="w-44"
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Projects</option>
              {projectsQuery.data?.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <Select
              className="w-36"
              value={contentType}
              onChange={(e) => {
                setContentType(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Types</option>
              <option value="movie">Movie</option>
              <option value="series">Series</option>
              <option value="animation">Animation</option>
              <option value="documentary">Documentary</option>
            </Select>
            <Select
              className="w-40"
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [f, o] = e.target.value.split(':');
                setSortBy(f);
                setSortOrder(o as 'asc' | 'desc');
              }}
            >
              <option value="extractedAt:desc">Newest First</option>
              <option value="title:asc">Title A–Z</option>
              <option value="releaseYear:desc">Release Year (Desc)</option>
              <option value="rating:desc">Rating (High–Low)</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="overflow-x-auto rounded-md border border-zinc-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="p-3 w-8">
                    <input
                      type="checkbox"
                      checked={
                        Boolean(recordsQuery.data?.records.length) &&
                        selectedIds.length === recordsQuery.data?.records.length
                      }
                      onChange={(e) =>
                        setSelectedIds(
                          e.target.checked
                            ? recordsQuery.data?.records.map((r) => r._id) ?? []
                            : [],
                        )
                      }
                    />
                  </th>
                  {visibleCols.includes('poster') && <th className="p-3">Poster</th>}
                  {visibleCols.includes('title') && <th className="p-3">Title</th>}
                  {visibleCols.includes('contentType') && <th className="p-3">Type</th>}
                  {visibleCols.includes('releaseYear') && <th className="p-3">Year</th>}
                  {visibleCols.includes('genres') && <th className="p-3">Genre</th>}
                  {visibleCols.includes('language') && <th className="p-3">Language</th>}
                  {visibleCols.includes('rating') && <th className="p-3">Rating</th>}
                  {visibleCols.includes('source') && <th className="p-3">Source</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {!recordsQuery.data?.records?.length ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-zinc-500">
                      No extracted records match the current filters.
                    </td>
                  </tr>
                ) : (
                  recordsQuery.data.records.map((rec) => (
                    <tr
                      key={rec._id}
                      onClick={() => openDetail(rec)}
                      className="cursor-pointer hover:bg-zinc-900/50"
                    >
                      <td className="p-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(rec._id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, rec._id]
                                : prev.filter((id) => id !== rec._id),
                            )
                          }
                        />
                      </td>
                      {visibleCols.includes('poster') && (
                        <td className="p-3">
                          {rec.posterUrl || rec.thumbnailUrl ? (
                            <img
                              src={rec.posterUrl || rec.thumbnailUrl}
                              alt={rec.title ?? 'Poster'}
                              className="h-11 w-8 rounded object-cover border border-zinc-800 bg-zinc-900"
                            />
                          ) : (
                            <div className="h-11 w-8 rounded border border-zinc-800 bg-zinc-900 flex items-center justify-center text-[10px] text-zinc-600">
                              N/A
                            </div>
                          )}
                        </td>
                      )}
                      {visibleCols.includes('title') && (
                        <td className="p-3 font-medium text-zinc-100 max-w-xs truncate">
                          {rec.title || 'Untitled'}
                        </td>
                      )}
                      {visibleCols.includes('contentType') && (
                        <td className="p-3">
                          <Badge variant="secondary">{rec.contentType || '—'}</Badge>
                        </td>
                      )}
                      {visibleCols.includes('releaseYear') && (
                        <td className="p-3 font-mono">{rec.releaseYear ?? '—'}</td>
                      )}
                      {visibleCols.includes('genres') && (
                        <td className="p-3 text-zinc-400 max-w-[180px] truncate">
                          {rec.genres?.join(', ') || '—'}
                        </td>
                      )}
                      {visibleCols.includes('language') && (
                        <td className="p-3 text-zinc-300">{rec.language || '—'}</td>
                      )}
                      {visibleCols.includes('rating') && (
                        <td className="p-3 font-mono text-amber-300">
                          {rec.rating !== undefined ? rec.rating : '—'}
                        </td>
                      )}
                      {visibleCols.includes('source') && (
                        <td className="p-3 font-mono text-zinc-400">{rec.sourceDomain}</td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>
              Page {recordsQuery.data?.page ?? 1} of {recordsQuery.data?.totalPages ?? 1}
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= (recordsQuery.data?.totalPages ?? 1)}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {activeRecord && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-[#0d0d11] border-l border-zinc-800 h-full overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-zinc-100">
                  {activeRecord.title || 'Record Details'}
                </h2>
                <p className="text-xs text-zinc-500">
                  Extracted {formatDateTime(activeRecord.extractedAt)} · Method:{' '}
                  {activeRecord.extractionMethod}
                </p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setActiveRecord(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            {activeRecord.posterUrl && (
              <img
                src={activeRecord.posterUrl}
                alt={activeRecord.title ?? 'Poster'}
                className="h-48 w-36 rounded-md object-cover border border-zinc-800"
              />
            )}

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <Label>Title</Label>
                <Input
                  value={editDraft.title}
                  onChange={(e) => setEditDraft((d) => ({ ...d, title: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Content Type</Label>
                  <Input
                    value={editDraft.contentType}
                    onChange={(e) =>
                      setEditDraft((d) => ({ ...d, contentType: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>Language</Label>
                  <Input
                    value={editDraft.language}
                    onChange={(e) => setEditDraft((d) => ({ ...d, language: e.target.value }))}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Description</Label>
                <Textarea
                  value={editDraft.description}
                  onChange={(e) =>
                    setEditDraft((d) => ({ ...d, description: e.target.value }))
                  }
                />
              </div>
              {feedback && <p className="text-emerald-400">{feedback}</p>}
              <div className="flex gap-2">
                <Button size="sm" onClick={handleSaveRecord}>
                  Save Edits
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={async () => {
                    await api.delete(`/records/${activeRecord._id}`);
                    setActiveRecord(null);
                    queryClient.invalidateQueries({ queryKey: ['records'] });
                  }}
                >
                  Delete Record
                </Button>
              </div>
            </div>

            <div className="border-t border-zinc-800 pt-4 space-y-2 text-xs">
              <p className="font-semibold text-zinc-300">Complete Metadata</p>
              <a
                href={activeRecord.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-indigo-400 hover:underline font-mono break-all"
              >
                {activeRecord.sourceUrl}
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
              <pre className="rounded-md border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300 overflow-auto max-h-64">
                {JSON.stringify(activeRecord, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
