import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  FolderKanban,
  FolderPlus,
  Link2,
  ScanSearch,
} from 'lucide-react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { formatDateTime } from '@/utils/cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface OverviewResponse {
  metrics: {
    totalProjects: number;
    totalUrlsSubmitted: number;
    successfullyProcessedUrls: number;
    failedUrls: number;
    totalRecordsExtracted: number;
    activeScrapingJobs: number;
  };
  jobStatusDistribution: Array<{ status: string; count: number }>;
  extractionTrends: Array<{ date: string; records: number }>;
  recentActivity: Array<{
    _id: string;
    name: string;
    status: string;
    totalUrls: number;
    completedUrls: number;
    failedUrls: number;
    extractedCount: number;
    updatedAt: string;
    projectId?: { _id: string; name: string; targetUrl: string; adapterName: string };
    websiteId?: { hostname: string; approvalStatus: string };
  }>;
  recentProjects: Array<{
    _id: string;
    name: string;
    targetUrl: string;
    adapterName: string;
    status: string;
    createdAt: string;
    websiteId?: { hostname: string; approvalStatus: string; executionEnabled: boolean };
    stats?: {
      totalUrls: number;
      completedUrls: number;
      failedUrls: number;
      extractedRecords: number;
    };
  }>;
}

export default function OverviewPage() {
  const navigate = useNavigate();
  const setActiveProjectId = useAuthStore((s) => s.setActiveProjectId);

  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard-overview'],
    queryFn: async () => {
      const res = await api.get<OverviewResponse>('/dashboard/overview');
      return res.data;
    },
    refetchInterval: 15_000,
  });

  const metrics = data?.metrics;

  const statCards = [
    {
      label: 'Total Projects',
      value: metrics?.totalProjects ?? 0,
      icon: FolderKanban,
      accent: 'text-indigo-400',
    },
    {
      label: 'Total URLs Submitted',
      value: metrics?.totalUrlsSubmitted ?? 0,
      icon: Link2,
      accent: 'text-sky-400',
    },
    {
      label: 'Processed URLs',
      value: metrics?.successfullyProcessedUrls ?? 0,
      icon: CheckCircle2,
      accent: 'text-emerald-400',
    },
    {
      label: 'Failed URLs',
      value: metrics?.failedUrls ?? 0,
      icon: AlertTriangle,
      accent: 'text-red-400',
    },
    {
      label: 'Extracted Records',
      value: metrics?.totalRecordsExtracted ?? 0,
      icon: Database,
      accent: 'text-violet-400',
    },
    {
      label: 'Active Scraping Jobs',
      value: metrics?.activeScrapingJobs ?? 0,
      icon: Activity,
      accent: 'text-amber-400',
    },
  ];

  const maxTrend = Math.max(1, ...(data?.extractionTrends?.map((t) => t.records) ?? [1]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
            Studio Overview
          </h1>
          <p className="text-sm text-zinc-400">
            Live database metrics, compliance status, and pipeline telemetry.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/analyzer')}>
            <ScanSearch className="h-3.5 w-3.5" />
            Analyze URL
          </Button>
          <Button size="sm" onClick={() => navigate('/projects/new')}>
            <FolderPlus className="h-3.5 w-3.5" />
            Create Project
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          Failed to load dashboard overview from backend.
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {statCards.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-400">{item.label}</span>
                  <Icon className={`h-4 w-4 ${item.accent}`} />
                </div>
                <div className="mt-2 text-2xl font-semibold tracking-tight text-zinc-100 font-mono">
                  {isLoading ? '—' : item.value.toLocaleString()}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Extraction Trends (Last 14 Days)</CardTitle>
            <CardDescription>Daily persisted records in MongoDB</CardDescription>
          </CardHeader>
          <CardContent>
            {!data?.extractionTrends?.length ? (
              <div className="h-44 flex items-center justify-center rounded-md border border-dashed border-zinc-800 text-xs text-zinc-500">
                No extracted records recorded in the last 14 days yet.
              </div>
            ) : (
              <div className="h-44 flex items-end gap-2 pt-4">
                {data.extractionTrends.map((point) => {
                  const pct = Math.max(8, Math.round((point.records / maxTrend) * 100));
                  return (
                    <div
                      key={point.date}
                      className="flex-1 flex flex-col items-center gap-1.5 min-w-[20px]"
                      title={`${point.date}: ${point.records} records`}
                    >
                      <span className="text-[10px] font-mono text-zinc-400">{point.records}</span>
                      <div className="w-full bg-zinc-900 rounded-t h-28 flex items-end overflow-hidden">
                        <div
                          className="w-full bg-indigo-500/80 hover:bg-indigo-400 transition-all rounded-t"
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-zinc-500 truncate max-w-full">
                        {point.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Job Status Distribution</CardTitle>
            <CardDescription>Breakdown across ScrapingJobs</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {!data?.jobStatusDistribution?.length ? (
              <p className="text-xs text-zinc-500 py-8 text-center">No jobs queued yet.</p>
            ) : (
              data.jobStatusDistribution.map((item) => (
                <div key={item.status} className="flex items-center justify-between text-xs">
                  <span className="uppercase font-mono text-zinc-300">{item.status}</span>
                  <Badge variant="secondary">{item.count}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent Projects</CardTitle>
            <CardDescription>Authorized targets and adapter assignments</CardDescription>
          </CardHeader>
          <CardContent>
            {!data?.recentProjects?.length ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                No projects yet. Create your first project to analyze an authorized domain.
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/70">
                {data.recentProjects.map((project) => (
                  <div
                    key={project._id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-100 truncate">{project.name}</p>
                      <p className="text-xs text-zinc-500 truncate font-mono">
                        {project.adapterName} · {project.targetUrl}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge
                        variant={
                          project.websiteId?.approvalStatus === 'approved'
                            ? 'success'
                            : 'warning'
                        }
                      >
                        {project.websiteId?.approvalStatus ?? 'unverified'}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setActiveProjectId(project._id);
                          navigate('/urls');
                        }}
                      >
                        Open
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Scraping Activity</CardTitle>
            <CardDescription>Latest job executions from Redis &amp; MongoDB</CardDescription>
          </CardHeader>
          <CardContent>
            {!data?.recentActivity?.length ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                No job activity recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/70">
                {data.recentActivity.map((job) => (
                  <div key={job._id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-100 truncate">{job.name}</p>
                      <p className="text-xs text-zinc-500 truncate">
                        {job.completedUrls}/{job.totalUrls} URLs · {job.extractedCount} records ·{' '}
                        {formatDateTime(job.updatedAt)}
                      </p>
                    </div>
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
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
