import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Lock, Settings2 } from 'lucide-react';
import { api, getApiErrorMessage } from '@/services/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import { Input, Label, Textarea } from '@/components/ui/input';

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [defaultConcurrency, setDefaultConcurrency] = useState(3);
  const [maxConcurrency, setMaxConcurrency] = useState(5);
  const [defaultRequestIntervalMs, setDefaultRequestIntervalMs] = useState(1500);
  const [defaultRetries, setDefaultRetries] = useState(2);
  const [enforceRobotsTxt, setEnforceRobotsTxt] = useState(true);
  const [requireUserAuthorization, setRequireUserAuthorization] = useState(true);
  const [allowlistText, setAllowlistText] = useState('');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: async () => {
      const { data } = await api.get('/settings');
      return data.settings as {
        defaultConcurrency: number;
        maxConcurrency: number;
        defaultRequestIntervalMs: number;
        defaultRetries: number;
        security: {
          enforceRobotsTxt: boolean;
          requireUserAuthorization: boolean;
          domainAllowlist: string[];
        };
      };
    },
  });

  const websitesQuery = useQuery({
    queryKey: ['websites'],
    queryFn: async () => {
      const { data } = await api.get('/websites');
      return data.websites as Array<{
        _id: string;
        hostname: string;
        adapterCategory: string;
        approvalStatus: string;
        executionEnabled: boolean;
        robotsTxtStatus: string;
        rateLimitMs: number;
      }>;
    },
  });

  useEffect(() => {
    if (settingsQuery.data) {
      setDefaultConcurrency(settingsQuery.data.defaultConcurrency);
      setMaxConcurrency(settingsQuery.data.maxConcurrency);
      setDefaultRequestIntervalMs(settingsQuery.data.defaultRequestIntervalMs);
      setDefaultRetries(settingsQuery.data.defaultRetries);
      setEnforceRobotsTxt(settingsQuery.data.security.enforceRobotsTxt);
      setRequireUserAuthorization(settingsQuery.data.security.requireUserAuthorization);
      setAllowlistText(settingsQuery.data.security.domainAllowlist.join('\n'));
    }
  }, [settingsQuery.data]);

  const handleSave = async () => {
    setMsg('');
    setErrMsg('');
    try {
      await api.put('/settings', {
        defaultConcurrency: Math.min(5, Math.max(1, defaultConcurrency)),
        maxConcurrency: Math.min(5, Math.max(1, maxConcurrency)),
        defaultRequestIntervalMs,
        defaultRetries,
        security: {
          enforceRobotsTxt,
          requireUserAuthorization,
          domainAllowlist: allowlistText
            .split(/\r?\n|,/)
            .map((s) => s.trim())
            .filter(Boolean),
        },
      });
      setMsg('Application settings saved and applied to worker runtime.');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    } catch (err) {
      setErrMsg(getApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Settings &amp; Compliance</h1>
        <p className="text-sm text-zinc-400">
          Configure BullMQ concurrency limits (1–5), conservative request intervals, and domain governance.
        </p>
      </div>

      {msg && (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" />
          {msg}
        </div>
      )}

      {errMsg && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {errMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings2 className="h-4 w-4 text-indigo-400" />
              Queue Concurrency &amp; Rate Limiting
            </CardTitle>
            <CardDescription>Default concurrency: 3 · Initial maximum: 5</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Default Concurrency (1–5)</Label>
                <Input
                  type="number"
                  min={1}
                  max={5}
                  value={defaultConcurrency}
                  onChange={(e) => setDefaultConcurrency(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Maximum Concurrency (1–5)</Label>
                <Input
                  type="number"
                  min={1}
                  max={5}
                  value={maxConcurrency}
                  onChange={(e) => setMaxConcurrency(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Request Interval (ms)</Label>
                <Input
                  type="number"
                  min={200}
                  max={60000}
                  value={defaultRequestIntervalMs}
                  onChange={(e) => setDefaultRequestIntervalMs(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Default Retries</Label>
                <Input
                  type="number"
                  min={0}
                  max={5}
                  value={defaultRetries}
                  onChange={(e) => setDefaultRetries(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-zinc-800 pt-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-zinc-200">Enforce robots.txt</p>
                  <p className="text-[11px] text-zinc-500">
                    Block disallowed paths and honor Crawl-delay
                  </p>
                </div>
                <Switch checked={enforceRobotsTxt} onCheckedChange={setEnforceRobotsTxt} />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-zinc-200">
                    Require Explicit User Authorization
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Mandate ToS check &amp; permission attestation per domain
                  </p>
                </div>
                <Switch
                  checked={requireUserAuthorization}
                  onCheckedChange={setRequireUserAuthorization}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Optional Domain Allowlist (one domain per line; blank allows any authorized domain)</Label>
              <Textarea
                className="font-mono text-xs"
                placeholder="example.com"
                value={allowlistText}
                onChange={(e) => setAllowlistText(e.target.value)}
              />
            </div>

            <Button onClick={handleSave}>Save Studio Settings</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Registered Websites &amp; Adapter Locks</CardTitle>
            <CardDescription>Domain-level compliance and execution state</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 max-h-[420px] overflow-y-auto text-xs">
            {!websitesQuery.data?.length ? (
              <p className="text-zinc-500 py-8 text-center">No domains inspected yet.</p>
            ) : (
              websitesQuery.data.map((site) => (
                <div
                  key={site._id}
                  className="flex items-center justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-950 p-3"
                >
                  <div>
                    <p className="font-mono font-medium text-zinc-100 flex items-center gap-1.5">
                      {!site.executionEnabled && <Lock className="h-3 w-3 text-amber-400" />}
                      {site.hostname}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      adapter: {site.adapterCategory} · robots: {site.robotsTxtStatus} · interval:{' '}
                      {site.rateLimitMs}ms
                    </p>
                  </div>
                  <Badge variant={site.executionEnabled ? 'success' : 'warning'}>
                    {site.approvalStatus}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
