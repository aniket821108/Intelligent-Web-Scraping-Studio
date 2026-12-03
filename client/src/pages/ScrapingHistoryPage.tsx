import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, RefreshCw } from 'lucide-react';
import { api, getApiErrorMessage } from '@/services/api';
import { formatDateTime } from '@/utils/cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function ScrapingHistoryPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const jobsQuery = useQuery({
    queryKey: ['jobs'],
    queryFn: async () => {
      const { data } = await api.get('/jobs');
      return data.jobs as Array<{
        _id: string;
        name: string;
        status: string;
        startedAt?: string;
        completedAt?: string;
        createdAt: string;
        totalUrls: number;
        completedUrls: number;
        failedUrls: number;
        extractedCount: number;
        projectId?: { _id: string; name: string };
        websiteId?: { hostname: string };
      }>;
    },
  });

  const detailQuery = useQuery({
    queryKey: ['history-job-detail', selectedJobId],
    enabled: Boolean(selectedJobId),
    queryFn: async () => {
      const { data } = await api.get(`/jobs/${selectedJobId}`);
      return data as {
        tasks: Array<{
          _id: string;
          url: string;
          status: string;
          errorMessage?: string;
        }>;
      };
    },
  });

  const handleRetryFailed = async (jobId: string) => {
    setErrorMsg('');
    try {
      await api.post(`/jobs/${jobId}/retry-failed`);
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      navigate(`/monitor?jobId=${jobId}`);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    }
  };

  const handleExportJob = async (jobId: string) => {
    const { data } = await api.post('/exports', {
      format: 'xlsx',
      scope: 'job',
      filters: { jobId },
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
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Scraping History</h1>
        <p className="text-sm text-zinc-400">
          Review completed and failed scraping runs, inspect failed URLs, retry tasks, or export results.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Historical Job Log</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border border-zinc-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="p-3">Project / Job</th>
                  <th className="p-3">Website</th>
                  <th className="p-3">Start Date</th>
                  <th className="p-3">Completion Date</th>
                  <th className="p-3">Total / OK / Fail</th>
                  <th className="p-3">Records</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {!jobsQuery.data?.length ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-zinc-500">
                      No scraping history recorded yet.
                    </td>
                  </tr>
                ) : (
                  jobsQuery.data.map((job) => (
                    <tr key={job._id}>
                      <td className="p-3">
                        <p className="font-medium text-zinc-100">{job.projectId?.name ?? '—'}</p>
                        <p className="text-[11px] text-zinc-500">{job.name}</p>
                      </td>
                      <td className="p-3 font-mono text-zinc-300">
                        {job.websiteId?.hostname ?? '—'}
                      </td>
                      <td className="p-3 text-zinc-400">
                        {formatDateTime(job.startedAt ?? job.createdAt)}
                      </td>
                      <td className="p-3 text-zinc-400">{formatDateTime(job.completedAt)}</td>
                      <td className="p-3 font-mono">
                        {job.totalUrls} / <span className="text-emerald-400">{job.completedUrls}</span> /{' '}
                        <span className="text-red-400">{job.failedUrls}</span>
                      </td>
                      <td className="p-3 font-mono">{job.extractedCount}</td>
                      <td className="p-3">
                        <Badge
                          variant={
                            job.status === 'completed'
                              ? 'success'
                              : job.status === 'failed'
                                ? 'destructive'
                                : 'secondary'
                          }
                        >
                          {job.status}
                        </Badge>
                      </td>
                      <td className="p-3">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSelectedJobId(job._id)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Inspect
                          </Button>
                          {job.failedUrls > 0 && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleRetryFailed(job._id)}
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Retry Failed
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleExportJob(job._id)}
                          >
                            <Download className="h-3.5 w-3.5" />
                            Export
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {selectedJobId && detailQuery.data && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Task Breakdown &amp; Failed URLs</CardTitle>
            <Button size="sm" variant="ghost" onClick={() => setSelectedJobId(null)}>
              Close
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 max-h-72 overflow-y-auto text-xs">
            {detailQuery.data.tasks.map((task) => (
              <div
                key={task._id}
                className="flex items-center justify-between gap-3 rounded border border-zinc-800 bg-zinc-950 p-2.5"
              >
                <div className="min-w-0">
                  <p className="font-mono text-zinc-200 truncate">{task.url}</p>
                  {task.errorMessage && (
                    <p className="text-red-400 truncate">{task.errorMessage}</p>
                  )}
                </div>
                <Badge
                  variant={
                    task.status === 'COMPLETED'
                      ? 'success'
                      : task.status === 'FAILED' || task.status === 'BLOCKED'
                        ? 'destructive'
                        : 'secondary'
                  }
                >
                  {task.status}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
