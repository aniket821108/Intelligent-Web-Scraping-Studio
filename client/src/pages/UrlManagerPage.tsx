import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Papa from 'papaparse';
import { URL_TASK_STATUSES, type UrlTaskStatus } from '@scraping-studio/shared';
import { Check, Link2, Play, Plus, Search, Trash2, Upload } from 'lucide-react';
import { api, getApiErrorMessage } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/controls';
import { Input, Label, Textarea } from '@/components/ui/input';

interface UrlPreviewResponse {
  items: Array<{
    rawUrl: string;
    normalizedUrl?: string;
    category: string;
    valid: boolean;
    isDuplicate: boolean;
    error?: string;
  }>;
  summary: {
    total: number;
    valid: number;
    invalid: number;
    duplicates: number;
  };
}

export default function UrlManagerPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeProjectId, setActiveProjectId } = useAuthStore();

  const [singleUrl, setSingleUrl] = useState('');
  const [singleCategory, setSingleCategory] = useState('catalogue');
  const [bulkText, setBulkText] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<UrlPreviewResponse | null>(null);
  const [pendingEntries, setPendingEntries] = useState<Array<{ url: string; category?: string }>>(
    [],
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: async () => {
      const { data } = await api.get('/projects');
      return data.projects as Array<{ _id: string; name: string; targetUrl: string }>;
    },
  });

  useEffect(() => {
    if (!activeProjectId && projectsQuery.data?.length) {
      setActiveProjectId(projectsQuery.data[0]._id);
    }
  }, [activeProjectId, projectsQuery.data, setActiveProjectId]);

  const tasksQuery = useQuery({
    queryKey: ['project-urls', activeProjectId, statusFilter, search],
    enabled: Boolean(activeProjectId),
    queryFn: async () => {
      const { data } = await api.get(`/urls/${activeProjectId}`, {
        params: {
          status: statusFilter || undefined,
          search: search || undefined,
          limit: 100,
        },
      });
      return data as {
        tasks: Array<{
          _id: string;
          url: string;
          category: string;
          status: UrlTaskStatus;
          attempts: number;
          recordsExtracted: number;
          errorMessage?: string;
        }>;
        total: number;
        statusCounts: Record<string, number>;
      };
    },
  });

  const handlePreview = async (entries: Array<{ url: string; category?: string }>) => {
    if (!activeProjectId || entries.length === 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      const { data } = await api.post<UrlPreviewResponse>('/urls/preview', {
        projectId: activeProjectId,
        entries,
      });
      setPendingEntries(entries);
      setPreview(data);
    } catch (err) {
      setFeedback({ type: 'error', msg: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCommitUrls = async (entriesToSave: Array<{ url: string; category?: string }>) => {
    if (!activeProjectId || entriesToSave.length === 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      const { data } = await api.post('/urls/bulk', {
        projectId: activeProjectId,
        entries: entriesToSave,
      });
      setFeedback({
        type: 'success',
        msg: `Added ${data.insertedCount} URLs (${data.duplicateCount} duplicates, ${data.invalidCount} invalid skipped).`,
      });
      setSingleUrl('');
      setBulkText('');
      setPreview(null);
      setPendingEntries([]);
      queryClient.invalidateQueries({ queryKey: ['project-urls', activeProjectId] });
    } catch (err) {
      setFeedback({ type: 'error', msg: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCsvUpload = (file?: File | null) => {
    if (!file) return;
    Papa.parse<string[]>(file, {
      skipEmptyLines: true,
      complete: (results) => {
        const rows = results.data
          .map((row) => ({
            url: String(row[0] ?? '').trim(),
            category: row[1] ? String(row[1]).trim() : 'csv',
          }))
          .filter((r) => r.url && !/^url$/i.test(r.url));
        if (rows.length === 0) {
          setFeedback({ type: 'error', msg: 'CSV file had no URL entries.' });
          return;
        }
        void handlePreview(rows);
      },
      error: (err) => {
        setFeedback({ type: 'error', msg: `CSV parse failed: ${err.message}` });
      },
    });
  };

  const handleDeleteSelected = async () => {
    if (!activeProjectId || selectedTaskIds.length === 0) return;
    setBusy(true);
    try {
      await api.delete(`/urls/${activeProjectId}`, { data: { taskIds: selectedTaskIds } });
      setSelectedTaskIds([]);
      queryClient.invalidateQueries({ queryKey: ['project-urls', activeProjectId] });
    } catch (err) {
      setFeedback({ type: 'error', msg: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleStartJobFromPending = async () => {
    if (!activeProjectId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const { data } = await api.post('/jobs', { projectId: activeProjectId });
      navigate(`/monitor?jobId=${data.job._id}`);
    } catch (err) {
      setFeedback({ type: 'error', msg: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const statusBadgeVariant = (status: UrlTaskStatus) => {
    if (status === 'COMPLETED') return 'success';
    if (status === 'FAILED' || status === 'BLOCKED') return 'destructive';
    if (status === 'PROCESSING' || status === 'QUEUED') return 'default';
    return 'secondary';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">URL Manager</h1>
          <p className="text-sm text-zinc-400">
            Bulk add, CSV import, SSRF-validate, deduplicate, and categorize target URLs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Select
            className="w-64"
            value={activeProjectId ?? ''}
            onChange={(e) => setActiveProjectId(e.target.value || null)}
          >
            <option value="">Select a project...</option>
            {projectsQuery.data?.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Button
            disabled={busy || !activeProjectId}
            onClick={handleStartJobFromPending}
          >
            <Play className="h-3.5 w-3.5" />
            Queue Pending URLs
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-md border p-3 text-xs ${
            feedback.type === 'error'
              ? 'border-red-500/30 bg-red-500/10 text-red-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <Plus className="h-4 w-4 text-indigo-400" />
              Single URL &amp; CSV Import
            </CardTitle>
            <CardDescription>Add one URL or upload a CSV file</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>URL</Label>
              <Input
                placeholder="https://example.com/movies/page-1"
                value={singleUrl}
                onChange={(e) => setSingleUrl(e.target.value)}
              />
              <Label>Category</Label>
              <Input
                placeholder="catalogue"
                value={singleCategory}
                onChange={(e) => setSingleCategory(e.target.value)}
              />
              <Button
                size="sm"
                className="w-full"
                disabled={busy || !activeProjectId || !singleUrl.trim()}
                onClick={() =>
                  handleCommitUrls([{ url: singleUrl.trim(), category: singleCategory }])
                }
              >
                <Link2 className="h-3.5 w-3.5" />
                Add URL
              </Button>
            </div>

            <div className="border-t border-zinc-800 pt-3 space-y-2">
              <Label className="flex items-center gap-1.5">
                <Upload className="h-3.5 w-3.5" />
                Upload CSV File (url, category)
              </Label>
              <input
                type="file"
                accept=".csv,text/csv"
                className="block w-full text-xs text-zinc-400 file:mr-3 file:rounded-md file:border file:border-zinc-700 file:bg-zinc-900 file:px-3 file:py-1.5 file:text-xs file:text-zinc-200 hover:file:bg-zinc-800"
                onChange={(e) => handleCsvUpload(e.target.files?.[0])}
              />
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Paste Multiple URLs</CardTitle>
            <CardDescription>One URL per line. Preview validates format, SSRF boundaries, and duplicates before submission.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              className="font-mono text-xs min-h-[130px]"
              placeholder={'https://example.com/movie/1\nhttps://example.com/movie/2'}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={busy || !activeProjectId || !bulkText.trim()}
                onClick={() => {
                  const entries = bulkText
                    .split(/\r?\n|,/)
                    .map((u) => u.trim())
                    .filter(Boolean)
                    .map((url) => ({ url, category: singleCategory || 'bulk' }));
                  void handlePreview(entries);
                }}
              >
                Validate &amp; Preview List
              </Button>
              {preview && (
                <Button
                  size="sm"
                  disabled={busy || preview.summary.valid === 0}
                  onClick={() => handleCommitUrls(pendingEntries)}
                >
                  <Check className="h-3.5 w-3.5" />
                  Submit {preview.summary.valid} Valid URLs
                </Button>
              )}
            </div>

            {preview && (
              <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3 text-xs space-y-2">
                <div className="flex flex-wrap gap-3">
                  <span>Total: {preview.summary.total}</span>
                  <span className="text-emerald-400">Valid: {preview.summary.valid}</span>
                  <span className="text-amber-400">Duplicates: {preview.summary.duplicates}</span>
                  <span className="text-red-400">Invalid/Blocked: {preview.summary.invalid}</span>
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 font-mono">
                  {preview.items.map((item, i) => (
                    <div key={i} className="flex items-center justify-between gap-2">
                      <span className="truncate text-zinc-300">{item.rawUrl}</span>
                      <Badge
                        variant={
                          !item.valid
                            ? 'destructive'
                            : item.isDuplicate
                              ? 'warning'
                              : 'success'
                        }
                      >
                        {!item.valid
                          ? item.error ?? 'Invalid'
                          : item.isDuplicate
                            ? 'Duplicate'
                            : 'Ready'}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Project URL Queue ({tasksQuery.data?.total ?? 0})</CardTitle>
            <CardDescription>Filter by task status or remove staged URLs</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-zinc-500" />
              <Input
                className="pl-8 w-52"
                placeholder="Search URLs..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select
              className="w-40"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              {URL_TASK_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st} ({tasksQuery.data?.statusCounts?.[st] ?? 0})
                </option>
              ))}
            </Select>
            {selectedTaskIds.length > 0 && (
              <Button variant="destructive" size="sm" onClick={handleDeleteSelected}>
                <Trash2 className="h-3.5 w-3.5" />
                Remove ({selectedTaskIds.length})
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border border-zinc-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="p-3 w-8">
                    <input
                      type="checkbox"
                      checked={
                        Boolean(tasksQuery.data?.tasks.length) &&
                        selectedTaskIds.length === tasksQuery.data?.tasks.length
                      }
                      onChange={(e) =>
                        setSelectedTaskIds(
                          e.target.checked
                            ? tasksQuery.data?.tasks.map((t) => t._id) ?? []
                            : [],
                        )
                      }
                    />
                  </th>
                  <th className="p-3">URL</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Records</th>
                  <th className="p-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {!tasksQuery.data?.tasks?.length ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-zinc-500">
                      No URLs in this project yet.
                    </td>
                  </tr>
                ) : (
                  tasksQuery.data.tasks.map((task) => (
                    <tr key={task._id} className="hover:bg-zinc-900/50">
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={selectedTaskIds.includes(task._id)}
                          onChange={(e) =>
                            setSelectedTaskIds((prev) =>
                              e.target.checked
                                ? [...prev, task._id]
                                : prev.filter((id) => id !== task._id),
                            )
                          }
                        />
                      </td>
                      <td className="p-3 font-mono text-zinc-200 max-w-md truncate">{task.url}</td>
                      <td className="p-3 text-zinc-400">{task.category}</td>
                      <td className="p-3">
                        <Badge variant={statusBadgeVariant(task.status)}>{task.status}</Badge>
                      </td>
                      <td className="p-3 font-mono">{task.recordsExtracted}</td>
                      <td className="p-3 text-zinc-500 max-w-xs truncate">
                        {task.errorMessage || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
