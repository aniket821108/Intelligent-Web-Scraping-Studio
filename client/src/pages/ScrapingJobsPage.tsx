import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Pause, Play, RefreshCw, Square } from 'lucide-react';
import { api, getApiErrorMessage } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { formatDateTime } from '@/utils/cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/controls';
import { Input, Label } from '@/components/ui/input';

export default function ScrapingJobsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const activeProjectId = useAuthStore((s) => s.activeProjectId);

  const [projectId, setProjectId] = useState(activeProjectId ?? '');
  const [jobName, setJobName] = useState('');
  const [concurrency, setConcurrency] = useState(3);
  const [priority, setPriority] = useState(5);
  const [retryAttempts, setRetryAttempts] = useState(2);
  const [requestIntervalMs, setRequestIntervalMs] = useState(1500);
  const [delayMinutes, setDelayMinutes] = useState(0);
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
      return data.jobs as Array<{
        _id: string;
        name: string;
        status: string;
        concurrency: number;
        priority: number;
        totalUrls: number;
        completedUrls: number;
        failedUrls: number;
        extractedCount: number;
        createdAt: string;
        projectId?: { _id: string; name: string };
      }>;
    },
    refetchInterval: 8_000,
  });

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const { data } = await api.post('/jobs', {
        projectId,
        name: jobName.trim() || undefined,
        concurrency: Math.min(5, Math.max(1, concurrency)),
        priority,
        retryAttempts,
        requestIntervalMs,
        delayMs: delayMinutes > 0 ? delayMinutes * 60_000 : 0,
      });
      setJobName('');
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      navigate(`/monitor?jobId=${data.job._id}`);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const runJobAction = async (jobId: string, action: 'pause' | 'resume' | 'stop' | 'retry-failed') => {
    setErrorMsg('');
    try {
      await api.post(`/jobs/${jobId}/${action}`);
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Scraping Jobs</h1>
        <p className="text-sm text-zinc-400">
          Schedule BullMQ jobs with controlled concurrency (1–5), retries, and per-domain rate limits.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Create &amp; Schedule Background Job</CardTitle>
          <CardDescription>Processes all PENDING URLs in the selected project</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateJob} className="grid grid-cols-1 gap-4 md:grid-cols-6 items-end">
            <div className="md:col-span-2 space-y-1.5">
              <Label>Project</Label>
              <Select value={projectId} onChange={(e) => setProjectId(e.target.value)} required>
                <option value="">Select project...</option>
                {projectsQuery.data?.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-2 space-y-1.5">
              <Label>Job Name (optional)</Label>
              <Input
                placeholder="Catalogue Batch Run"
                value={jobName}
                onChange={(e) => setJobName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Concurrency (1-5)</Label>
              <Input
                type="number"
                min={1}
                max={5}
                value={concurrency}
                onChange={(e) => setConcurrency(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Interval (ms)</Label>
              <Input
                type="number"
                min={500}
                max={60000}
                value={requestIntervalMs}
                onChange={(e) => setRequestIntervalMs(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Priority (1-10)</Label>
              <Input
                type="number"
                min={1}
                max={10}
                value={priority}
                onChange={(e) => setPriority(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Retries (0-5)</Label>
              <Input
                type="number"
                min={0}
                max={5}
                value={retryAttempts}
                onChange={(e) => setRetryAttempts(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Schedule Delay (min)</Label>
              <Input
                type="number"
                min={0}
                max={1440}
                value={delayMinutes}
                onChange={(e) => setDelayMinutes(Number(e.target.value))}
              />
            </div>
            <div className="md:col-span-3 flex justify-end">
              <Button type="submit" disabled={busy || !projectId}>
                <Play className="h-3.5 w-3.5" />
                {busy ? 'Queueing...' : 'Start Scraping Job'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Active &amp; Queued Jobs</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border border-zinc-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="p-3">Job</th>
                  <th className="p-3">Project</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Progress</th>
                  <th className="p-3">Extracted</th>
                  <th className="p-3">Created</th>
                  <th className="p-3 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {!jobsQuery.data?.length ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-zinc-500">
                      No scraping jobs found.
                    </td>
                  </tr>
                ) : (
                  jobsQuery.data.map((job) => (
                    <tr key={job._id} className="hover:bg-zinc-900/40">
                      <td className="p-3 font-medium text-zinc-100">{job.name}</td>
                      <td className="p-3 text-zinc-400">{job.projectId?.name ?? '—'}</td>
                      <td className="p-3">
                        <Badge
                          variant={
                            job.status === 'completed'
                              ? 'success'
                              : job.status === 'failed'
                                ? 'destructive'
                                : job.status === 'running'
                                  ? 'default'
                                  : 'secondary'
                          }
                        >
                          {job.status}
                        </Badge>
                      </td>
                      <td className="p-3 font-mono">
                        {job.completedUrls}/{job.totalUrls} ({job.failedUrls} failed)
                      </td>
                      <td className="p-3 font-mono">{job.extractedCount}</td>
                      <td className="p-3 text-zinc-500">{formatDateTime(job.createdAt)}</td>
                      <td className="p-3">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/monitor?jobId=${job._id}`)}
                          >
                            <Activity className="h-3 w-3" />
                            Monitor
                          </Button>
                          {job.status === 'running' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => runJobAction(job._id, 'pause')}
                            >
                              <Pause className="h-3 w-3" />
                            </Button>
                          )}
                          {job.status === 'paused' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => runJobAction(job._id, 'resume')}
                            >
                              <Play className="h-3 w-3" />
                            </Button>
                          )}
                          {(job.status === 'running' || job.status === 'queued' || job.status === 'paused') && (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => runJobAction(job._id, 'stop')}
                            >
                              <Square className="h-3 w-3" />
                            </Button>
                          )}
                          {job.failedUrls > 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => runJobAction(job._id, 'retry-failed')}
                            >
                              <RefreshCw className="h-3 w-3" />
                            </Button>
                          )}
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
    </div>
  );
}
