import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { api, getApiErrorMessage } from '@/services/api';
import { formatDateTime } from '@/utils/cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/controls';
import { Label } from '@/components/ui/input';

export default function ExportCenterPage() {
  const queryClient = useQueryClient();
  const [format, setFormat] = useState<'csv' | 'xlsx'>('xlsx');
  const [scope, setScope] = useState<'all' | 'project' | 'job' | 'contentType'>('all');
  const [projectId, setProjectId] = useState('');
  const [jobId, setJobId] = useState('');
  const [contentType, setContentType] = useState('movie');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: async () => {
      const { data } = await api.get('/projects');
      return data.projects as Array<{ _id: string; name: string }>;
    },
  });

  const jobsQuery = useQuery({
    queryKey: ['jobs'],
    queryFn: async () => {
      const { data } = await api.get('/jobs');
      return data.jobs as Array<{ _id: string; name: string }>;
    },
  });

  const historyQuery = useQuery({
    queryKey: ['exports-history'],
    queryFn: async () => {
      const { data } = await api.get('/exports');
      return data.history as Array<{
        _id: string;
        format: 'csv' | 'xlsx';
        scope: string;
        recordCount: number;
        fileName: string;
        fileSizeBytes: number;
        createdAt: string;
      }>;
    },
  });

  const downloadExport = async (exportId: string, fileName: string) => {
    const res = await api.get(`/exports/${exportId}/download`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerate = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const filters: Record<string, string> = {};
      if (scope === 'project' && projectId) filters.projectId = projectId;
      if (scope === 'job' && jobId) filters.jobId = jobId;
      if (scope === 'contentType' && contentType) filters.contentType = contentType;

      const { data } = await api.post('/exports', { format, scope, filters });
      queryClient.invalidateQueries({ queryKey: ['exports-history'] });
      await downloadExport(data.exportEntry._id, data.exportEntry.fileName);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Export Center</h1>
        <p className="text-sm text-zinc-400">
          Generate formatted Excel (.xlsx via ExcelJS) or CSV (via PapaParse) reports and track export history.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Generate Export</CardTitle>
          <CardDescription>Choose export format and dataset scope</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-4 items-end">
          <div className="space-y-1.5">
            <Label>Format</Label>
            <Select
              value={format}
              onChange={(e) => setFormat(e.target.value as 'csv' | 'xlsx')}
            >
              <option value="xlsx">Excel Workbook (.xlsx)</option>
              <option value="csv">CSV File (.csv)</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Scope</Label>
            <Select
              value={scope}
              onChange={(e) =>
                setScope(e.target.value as 'all' | 'project' | 'job' | 'contentType')
              }
            >
              <option value="all">All Extracted Records</option>
              <option value="project">By Project</option>
              <option value="job">By Scraping Job</option>
              <option value="contentType">By Content Type</option>
            </Select>
          </div>

          {scope === 'project' && (
            <div className="space-y-1.5">
              <Label>Project</Label>
              <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">Select project...</option>
                {projectsQuery.data?.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {scope === 'job' && (
            <div className="space-y-1.5">
              <Label>Scraping Job</Label>
              <Select value={jobId} onChange={(e) => setJobId(e.target.value)}>
                <option value="">Select job...</option>
                {jobsQuery.data?.map((j) => (
                  <option key={j._id} value={j._id}>
                    {j.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {scope === 'contentType' && (
            <div className="space-y-1.5">
              <Label>Content Type</Label>
              <Select value={contentType} onChange={(e) => setContentType(e.target.value)}>
                <option value="movie">Movie</option>
                <option value="series">Series</option>
                <option value="animation">Animation</option>
                <option value="documentary">Documentary</option>
              </Select>
            </div>
          )}

          <div>
            <Button onClick={handleGenerate} disabled={busy}>
              <Download className="h-4 w-4" />
              {busy ? 'Generating...' : 'Generate & Download'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Export History</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border border-zinc-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="p-3">File</th>
                  <th className="p-3">Format</th>
                  <th className="p-3">Scope</th>
                  <th className="p-3">Records</th>
                  <th className="p-3">Size</th>
                  <th className="p-3">Created</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {!historyQuery.data?.length ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-zinc-500">
                      No exports generated yet.
                    </td>
                  </tr>
                ) : (
                  historyQuery.data.map((entry) => (
                    <tr key={entry._id}>
                      <td className="p-3 font-mono text-zinc-200 flex items-center gap-2">
                        {entry.format === 'xlsx' ? (
                          <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <FileText className="h-4 w-4 text-sky-400" />
                        )}
                        {entry.fileName}
                      </td>
                      <td className="p-3 uppercase">
                        <Badge variant="secondary">{entry.format}</Badge>
                      </td>
                      <td className="p-3">{entry.scope}</td>
                      <td className="p-3 font-mono">{entry.recordCount}</td>
                      <td className="p-3 font-mono">
                        {(entry.fileSizeBytes / 1024).toFixed(1)} KB
                      </td>
                      <td className="p-3 text-zinc-400">{formatDateTime(entry.createdAt)}</td>
                      <td className="p-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => downloadExport(entry._id, entry.fileName)}
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </Button>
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
