import { useState } from 'react';
import type { EngineType, PageAnalysis } from '@scraping-studio/shared';
import { Code2, Play, ScanSearch } from 'lucide-react';
import { api, getApiErrorMessage } from '@/services/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/controls';
import { Input, Label, Textarea } from '@/components/ui/input';

export default function WebsiteAnalyzerPage() {
  const [url, setUrl] = useState('');
  const [adapterName, setAdapterName] = useState('GenericWebsiteAdapter');
  const [enginePreference, setEnginePreference] = useState<EngineType>('auto');
  const [analysis, setAnalysis] = useState<PageAnalysis | null>(null);

  const [selectorInput, setSelectorInput] = useState('.movie-title');
  const [xpathInput, setXpathInput] = useState('');
  const [attrInput, setAttrInput] = useState('');
  const [selectorPreview, setSelectorPreview] = useState<{
    valid: boolean;
    matchCount: number;
    sampleValues: string[];
    error?: string;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const runAnalysis = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      const { data } = await api.post<{ analysis: PageAnalysis }>('/analyzer/analyze', {
        url: url.trim(),
        adapterName,
        enginePreference,
      });
      setAnalysis(data.analysis);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const runSelectorTest = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      const { data } = await api.post('/analyzer/test-selector', {
        url: url.trim(),
        selector: selectorInput,
        xpath: xpathInput || undefined,
        attribute: attrInput || undefined,
        enginePreference,
      });
      setSelectorPreview(data.preview);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Website Analyzer</h1>
        <p className="text-sm text-zinc-400">
          Inspect authorized page DOM structures, structured metadata, and test CSS/XPath selectors.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Analyze Authorized Target Page</CardTitle>
          <CardDescription>
            Domains must pass compliance &amp; authorization verification in New Scraping Project first (or use InspectionOnlyAdapter mode).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end">
          <div className="md:col-span-6 space-y-1.5">
            <Label htmlFor="analyzerUrl">Target URL</Label>
            <Input
              id="analyzerUrl"
              placeholder="https://example.com or http://127.0.0.1:4175/catalogue"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </div>
          <div className="md:col-span-3 space-y-1.5">
            <Label>Adapter</Label>
            <Select value={adapterName} onChange={(e) => setAdapterName(e.target.value)}>
              <option value="GenericWebsiteAdapter">GenericWebsiteAdapter</option>
              <option value="CustomWebsiteAdapter">CustomWebsiteAdapter</option>
              <option value="MovieCatalogueAdapter">MovieCatalogueAdapter</option>
              <option value="InspectionOnlyAdapter">InspectionOnlyAdapter</option>
            </Select>
          </div>
          <div className="md:col-span-3 flex gap-2">
            <Select
              value={enginePreference}
              onChange={(e) => setEnginePreference(e.target.value as EngineType)}
            >
              <option value="auto">Auto</option>
              <option value="cheerio">Cheerio</option>
              <option value="playwright">Playwright</option>
            </Select>
            <Button onClick={runAnalysis} disabled={busy || !url.trim()}>
              <ScanSearch className="h-4 w-4" />
              Analyze
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Code2 className="h-4 w-4 text-indigo-400" />
              Live Selector Validator &amp; Preview
            </CardTitle>
            <CardDescription>Test CSS selectors or XPath expressions</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label>CSS Selector</Label>
              <Input
                className="font-mono text-xs"
                value={selectorInput}
                onChange={(e) => setSelectorInput(e.target.value)}
                placeholder=".movie-card .movie-title"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Optional XPath</Label>
                <Input
                  className="font-mono text-xs"
                  value={xpathInput}
                  onChange={(e) => setXpathInput(e.target.value)}
                  placeholder="//h2/text()"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Attribute (optional)</Label>
                <Input
                  className="font-mono text-xs"
                  value={attrInput}
                  onChange={(e) => setAttrInput(e.target.value)}
                  placeholder="src or href"
                />
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy || !url.trim()}
              onClick={runSelectorTest}
            >
              <Play className="h-3.5 w-3.5" />
              Test Selector
            </Button>

            {selectorPreview && (
              <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <Badge variant={selectorPreview.valid ? 'success' : 'destructive'}>
                    {selectorPreview.valid ? 'Valid Selector' : 'Invalid'}
                  </Badge>
                  <span className="font-mono text-zinc-400">
                    Matches: {selectorPreview.matchCount}
                  </span>
                </div>
                {selectorPreview.error && (
                  <p className="text-red-400">{selectorPreview.error}</p>
                )}
                {selectorPreview.sampleValues.length > 0 && (
                  <Textarea
                    readOnly
                    className="font-mono text-xs min-h-[110px]"
                    value={selectorPreview.sampleValues.join('\n')}
                  />
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Detected Page Structure</CardTitle>
            <CardDescription>
              {analysis
                ? `${analysis.pageTitle} (${analysis.engineUsed})`
                : 'Run analysis to inspect DOM structure'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!analysis ? (
              <div className="h-52 flex items-center justify-center rounded-md border border-dashed border-zinc-800 text-xs text-zinc-500">
                Analysis output will appear here.
              </div>
            ) : (
              <div className="space-y-3 text-xs max-h-80 overflow-y-auto">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="secondary">Headings: {analysis.headings.length}</Badge>
                  <Badge variant="secondary">Cards: {analysis.cards.length}</Badge>
                  <Badge variant="secondary">Lists: {analysis.lists.length}</Badge>
                  <Badge variant="secondary">Tables: {analysis.tables.length}</Badge>
                  <Badge variant="secondary">JSON-LD: {analysis.jsonLd.length}</Badge>
                </div>

                {analysis.cards.length > 0 && (
                  <div className="rounded border border-zinc-800 bg-zinc-950 p-2.5 space-y-1">
                    <p className="font-medium text-zinc-200">Card Containers</p>
                    {analysis.cards.map((c) => (
                      <p key={c.selector} className="font-mono text-indigo-300">
                        {c.selector} · {c.itemCount} items
                      </p>
                    ))}
                  </div>
                )}

                <div className="rounded border border-zinc-800 bg-zinc-950 p-2.5 space-y-1">
                  <p className="font-medium text-zinc-200">Auto-Detected Fields</p>
                  {analysis.detectedFields.map((f) => (
                    <div key={f.key} className="flex justify-between gap-2 border-t border-zinc-900 pt-1">
                      <span className="font-mono text-zinc-300">{f.key}</span>
                      <span className="text-zinc-500 truncate max-w-[260px]">
                        {f.sampleValue || f.selector}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
