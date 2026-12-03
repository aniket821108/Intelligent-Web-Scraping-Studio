import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AIProvider } from '@scraping-studio/shared';
import { Bot, CheckCircle2, Lock, Sparkles } from 'lucide-react';
import { api, getApiErrorMessage } from '@/services/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, Switch } from '@/components/ui/controls';
import { Input, Label, Textarea } from '@/components/ui/input';

export default function AiConfigPage() {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState<AIProvider>('gemini');
  const [model, setModel] = useState('gemini-3.8-flash');
  const [maxTokenBudget, setMaxTokenBudget] = useState(2000);
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [openAiApiKey, setOpenAiApiKey] = useState('');

  const [snippet, setSnippet] = useState(
    'Cyber Horizon (2025) - Sci-Fi / Thriller directed by Elena Vance. Rating: 8.6/10. Duration: 2h 14m.',
  );
  const [previewJson, setPreviewJson] = useState('');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: async () => {
      const { data } = await api.get('/settings');
      return data.settings as {
        ai: {
          enabled: boolean;
          provider: AIProvider;
          model: string;
          maxTokenBudget: number;
          hasGeminiKey: boolean;
          geminiKeyMasked: string;
          hasOpenAiKey: boolean;
          openAiKeyMasked: string;
        };
      };
    },
  });

  useEffect(() => {
    if (settingsQuery.data?.ai) {
      setEnabled(settingsQuery.data.ai.enabled);
      setProvider(settingsQuery.data.ai.provider);
      setModel(settingsQuery.data.ai.model);
      setMaxTokenBudget(settingsQuery.data.ai.maxTokenBudget);
    }
  }, [settingsQuery.data]);

  const handleSave = async () => {
    setBusy(true);
    setMsg('');
    setErrMsg('');
    try {
      await api.put('/settings', {
        ai: {
          enabled,
          provider,
          model,
          maxTokenBudget,
          geminiApiKey: geminiApiKey.trim() || undefined,
          openAiApiKey: openAiApiKey.trim() || undefined,
        },
      });
      setGeminiApiKey('');
      setOpenAiApiKey('');
      setMsg('AI settings encrypted and saved on backend.');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    } catch (err) {
      setErrMsg(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSnippetTest = async () => {
    setBusy(true);
    setMsg('');
    setErrMsg('');
    setPreviewJson('');
    try {
      const savedAi = settingsQuery.data?.ai;
      const needsSync =
        !savedAi ||
        savedAi.enabled !== enabled ||
        savedAi.provider !== provider ||
        savedAi.model !== model ||
        savedAi.maxTokenBudget !== maxTokenBudget ||
        Boolean(geminiApiKey.trim()) ||
        Boolean(openAiApiKey.trim());

      if (needsSync) {
        await api.put('/settings', {
          ai: {
            enabled,
            provider,
            model,
            maxTokenBudget,
            geminiApiKey: geminiApiKey.trim() || undefined,
            openAiApiKey: openAiApiKey.trim() || undefined,
          },
        });
        setGeminiApiKey('');
        setOpenAiApiKey('');
        await queryClient.invalidateQueries({ queryKey: ['settings'] });
      }

      const { data } = await api.post('/ai/extract-preview', { snippet });
      setPreviewJson(JSON.stringify(data, null, 2));
    } catch (err) {
      setErrMsg(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">AI Configuration</h1>
        <p className="text-sm text-zinc-400">
          Optional structured extraction via Google Gemini or OpenAI when DOM extraction is insufficient.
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
              <Bot className="h-4 w-4 text-indigo-400" />
              Provider &amp; Encrypted Key Vault
            </CardTitle>
            <CardDescription>
              Keys are AES-256-GCM encrypted at rest and never exposed back to the browser.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-950 p-3">
              <div>
                <p className="text-xs font-medium text-zinc-200">Enable Optional AI Fallback</p>
                <p className="text-[11px] text-zinc-500">
                  DOM extraction remains primary; AI sends compact text snippets only.
                </p>
              </div>
              <Switch checked={enabled} onCheckedChange={setEnabled} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Provider</Label>
                <Select
                  value={provider}
                  onChange={(e) => {
                    const p = e.target.value as AIProvider;
                    setProvider(p);
                    setModel(p === 'gemini' ? 'gemini-3.8-flash' : 'gpt-4o-mini');
                  }}
                >
                  <option value="gemini">Google Gemini</option>
                  <option value="openai">OpenAI</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Model</Label>
                <Input value={model} onChange={(e) => setModel(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Max Token Budget</Label>
              <Input
                type="number"
                min={100}
                max={32000}
                value={maxTokenBudget}
                onChange={(e) => setMaxTokenBudget(Number(e.target.value))}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Google Gemini API Key</Label>
                {settingsQuery.data?.ai.hasGeminiKey && (
                  <Badge variant="success" className="font-mono">
                    <Lock className="h-3 w-3 mr-1" />
                    Configured (Encrypted)
                  </Badge>
                )}
              </div>
              <Input
                type="password"
                placeholder="Leave blank to keep existing key"
                value={geminiApiKey}
                onChange={(e) => setGeminiApiKey(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>OpenAI API Key</Label>
                {settingsQuery.data?.ai.hasOpenAiKey && (
                  <Badge variant="success" className="font-mono">
                    <Lock className="h-3 w-3 mr-1" />
                    Configured (Encrypted)
                  </Badge>
                )}
              </div>
              <Input
                type="password"
                placeholder="Leave blank to keep existing key"
                value={openAiApiKey}
                onChange={(e) => setOpenAiApiKey(e.target.value)}
              />
            </div>

            <Button onClick={handleSave} disabled={busy}>
              Save AI Configuration
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-400" />
              Structured JSON Extraction Test
            </CardTitle>
            <CardDescription>
              Validate Zod-checked structured extraction using a compact text snippet
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Label>Unstructured Text Snippet</Label>
            <Textarea
              className="min-h-[120px] text-xs"
              value={snippet}
              onChange={(e) => setSnippet(e.target.value)}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={busy || !enabled}
              onClick={handleSnippetTest}
            >
              Run Zod-Validated AI Test
            </Button>
            {previewJson && (
              <pre className="rounded-md border border-zinc-800 bg-zinc-950 p-3 text-xs font-mono text-zinc-200 overflow-auto max-h-60">
                {previewJson}
              </pre>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
