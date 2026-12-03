import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pause, Play, RefreshCw, Square, Wifi, WifiOff } from 'lucide-react';
import { useSocketMonitor } from '@/hooks/useSocketMonitor';
import { api, getApiErrorMessage } from '@/services/api';
import { useMonitorStore } from '@/store/monitorStore';
import { formatDuration } from '@/utils/cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress, Select } from '@/components/ui/controls';

export default function LiveMonitorPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [errorMsg, setErrorMsg] = useState('');

  const jobsQuery = useQuery({
    queryKey: ['jobs'],
    queryFn: async () => {
      const { data } = await api.get('/jobs');
      return data.jobs as Array<{ _id: string; name: string; status: string }>;
    },
  });

  const jobIdParam = searchParams.get('jobId') || jobsQuery.data?.[0]?._id || '';

  useEffect(() => {
    if (!searchParams.get('jobId') && jobsQuery.data?.[0]?._id) {
      setSearchParams({ jobId: jobsQuery.data[0]._id }, { replace: true });
    }
  }, [jobsQuery.data, searchParams, setSearchParams]);

  useSocketMonitor(jobIdParam);

  const socketConnected = useMonitorStore((s) => s.socketConnected);
  const liveProgress = useMonitorStore((s) => (jobIdParam ? s.jobProgress[jobIdParam] : undefined));
  const liveTasksMap = useMonitorStore((s) => (jobIdParam ? s.taskUpdates[jobIdParam] : undefined));
  const logs = useMonitorStore((s) => s.logs);

  const detailQuery = useQuery({
    queryKey: ['job-detail', jobIdParam],
    enabled: Boolean(jobIdParam),
    queryFn: async () => {
      const { data } = await api.get(`/jobs/${jobIdParam}`);
      return data as {
        job: {
          _id: string;
          name: string;
          status: string;
          totalUrls: number;
          completedUrls: number;
          failedUrls: number;
          skippedUrls: number;
          blockedUrls: number;
          extractedCount: number;
          currentUrl?: string;
          startedAt?: string;
          completedAt?: string;
          createdAt: string;
        };
        tasks: Array<{
          _id: string;
          url: string;
          status: string;
          engineUsed?: string;
          durationMs?: number;
          recordsExtracted: number;
          errorMessage?: string;
        }>;
      };
    },
    refetchInterval: 5_000,
  });

  const job = detailQuery.data?.job;
  const total = liveProgress?.totalUrls ?? job?.totalUrls ?? 0;
  const completed = liveProgress?.completedUrls ?? job?.completedUrls ?? 0;
  const failed = liveProgress?.failedUrls ?? job?.failedUrls ?? 0;
  const skipped = liveProgress?.skippedUrls ?? job?.skippedUrls ?? 0;
  const blocked = liveProgress?.blockedUrls ?? job?.blockedUrls ?? 0;
  const pending = Math.max(0, total - (completed + failed + skipped + blocked));
  const pct =
    liveProgress?.progressPercent ??
    (total > 0 ? Math.round(((completed + failed + skipped + blocked) / total) * 100) : 0);
  const status = liveProgress?.status ?? job?.status ?? 'idle';
  const currentUrl = liveProgress?.currentUrl ?? job?.currentUrl ?? '—';
  const durationMs =
    liveProgress?.durationMs ??
    (job?.startedAt
      ? (job.completedAt ? new Date(job.completedAt).getTime() : Date.now()) -
        new Date(job.startedAt).getTime()
      : 0);

  const tasks = (detailQuery.data?.tasks ?? []).map((t) => {
    const live = liveTasksMap?.[t._id];
    return live ? { ...t, ...live } : t;
  });

  const triggerAction = async (action: 'pause' | 'resume' | 'stop' | 'retry-failed') => {
    if (!jobIdParam) return;
    setErrorMsg('');
    try {
      await api.post(`/jobs/${jobIdParam}/${action}`);
      queryClient.invalidateQueries({ queryKey: ['job-detail', jobIdParam] });
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Live Monitor</h1>
          <p className="text-sm text-zinc-400">
            Real-time Socket.IO telemetry stream directly from BullMQ workers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant={socketConnected ? 'success' : 'warning'} className="gap-1.5">
            {socketConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {socketConnected ? 'Socket Live' : 'Connecting...'}
          </Badge>
          <Select
            className="w-64"
            value={jobIdParam}
            onChange={(e) => setSearchParams({ jobId: e.target.value })}
          >
            <option value="">Select job to monitor...</option>
            {jobsQuery.data?.map((j) => (
              <option key={j._id} value={j._id}>
                {j.name} ({j.status})
              </option>
            ))}
          </Select>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              {job?.name ?? 'No job selected'}
              <Badge variant={status === 'running' ? 'default' : status === 'completed' ? 'success' : 'secondary'}>
                {status}
              </Badge>
            </CardTitle>
            <CardDescription className="font-mono truncate max-w-2xl">
              Current URL: {currentUrl}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!jobIdParam || status !== 'running'}
              onClick={() => triggerAction('pause')}
            >
              <Pause className="h-3.5 w-3.5" />
              Pause
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!jobIdParam || status !== 'paused'}
              onClick={() => triggerAction('resume')}
            >
              <Play className="h-3.5 w-3.5" />
              Resume
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!jobIdParam || status === 'completed' || status === 'cancelled'}
              onClick={() => triggerAction('stop')}
            >
              <Square className="h-3.5 w-3.5" />
              Stop
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!jobIdParam || failed === 0}
              onClick={() => triggerAction('retry-failed')}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Failed ({failed})
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-zinc-400">
              <span>Overall Progress</span>
              <span className="font-mono text-zinc-200">
                {pct}% · Duration: {formatDuration(durationMs)}
              </span>
            </div>
            <Progress value={pct} />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
            <div className="rounded border border-zinc-800 bg-zinc-950 p-3">
              <p className="text-zinc-500">Total URLs</p>
              <p className="text-lg font-mono font-semibold text-zinc-100">{total}</p>
            </div>
            <div className="rounded border border-zinc-800 bg-zinc-950 p-3">
              <p className="text-zinc-500">Completed</p>
              <p className="text-lg font-mono font-semibold text-emerald-400">{completed}</p>
            </div>
            <div className="rounded border border-zinc-800 bg-zinc-950 p-3">
              <p className="text-zinc-500">Failed</p>
              <p className="text-lg font-mono font-semibold text-red-400">{failed}</p>
            </div>
            <div className="rounded border border-zinc-800 bg-zinc-950 p-3">
              <p className="text-zinc-500">Pending / Queued</p>
              <p className="text-lg font-mono font-semibold text-sky-400">{pending}</p>
            </div>
            <div className="rounded border border-zinc-800 bg-zinc-950 p-3">
              <p className="text-zinc-500">Records Extracted</p>
              <p className="text-lg font-mono font-semibold text-indigo-400">
                {liveProgress?.extractedCount ?? job?.extractedCount ?? 0}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Individual URL Progress</CardTitle>
          </CardHeader>
          <CardContent className="max-h-96 overflow-y-auto space-y-2">
            {tasks.length === 0 ? (
              <p className="text-xs text-zinc-500 py-8 text-center">No URL tasks for this job.</p>
            ) : (
              tasks.map((task, idx) => (
                <div
                  key={task._id}
                  className="flex items-center justify-between gap-3 rounded-md border border-zinc-800/80 bg-zinc-950 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-zinc-200 truncate">
                      URL {idx + 1}: {task.url}
                    </p>
                    {task.errorMessage && (
                      <p className="text-[11px] text-red-400 truncate">{task.errorMessage}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {task.durationMs !== undefined && (
                      <span className="font-mono text-[11px] text-zinc-500">
                        {task.durationMs}ms
                      </span>
                    )}
                    <Badge
                      variant={
                        task.status === 'COMPLETED'
                          ? 'success'
                          : task.status === 'FAILED' || task.status === 'BLOCKED'
                            ? 'destructive'
                            : task.status === 'PROCESSING'
                              ? 'default'
                              : 'secondary'
                      }
                    >
                      {task.status}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Worker Event Stream</CardTitle>
          </CardHeader>
          <CardContent className="max-h-96 overflow-y-auto space-y-1.5 font-mono text-[11px]">
            {logs.length === 0 ? (
              <p className="text-zinc-500 py-8 text-center">Waiting for backend events...</p>
            ) : (
              logs.map((log) => (
                <div key={log.id} className="border-b border-zinc-900 pb-1">
                  <span className="text-zinc-500">[{log.timestamp}] </span>
                  <span
                    className={
                      log.level === 'error'
                        ? 'text-red-400'
                        : log.level === 'warn'
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                    }
                  >
                    {log.message}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
