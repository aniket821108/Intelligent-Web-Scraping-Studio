import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type {
  EngineType,
  ExtractionField,
  PageAnalysis,
} from '@scraping-studio/shared';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Lock,
  Plus,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, getApiErrorMessage } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, Switch } from '@/components/ui/controls';
import { Input, Label, Textarea } from '@/components/ui/input';

interface InspectionResponse {
  website: {
    _id: string;
    hostname: string;
    adapterCategory: string;
    approvalStatus: string;
    executionEnabled: boolean;
    robotsTxtStatus: string;
    robotsCrawlDelayMs: number;
    robotsRawSnippet: string;
    tosChecked: boolean;
    userAuthorizationConfirmed: boolean;
  };
  restrictedRule?: {
    lockedInspectionOnly: boolean;
    reason: string;
  } | null;
  canAutomate: boolean;
  blockReasons: string[];
}

export default function NewProjectPage() {
  const navigate = useNavigate();
  const setActiveProjectId = useAuthStore((s) => s.setActiveProjectId);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [adapterName, setAdapterName] = useState('GenericWebsiteAdapter');
  const [enginePreference, setEnginePreference] = useState<EngineType>('auto');
  const [aiEnabled, setAiEnabled] = useState(false);

  const [inspection, setInspection] = useState<InspectionResponse | null>(null);
  const [tosChecked, setTosChecked] = useState(false);
  const [authConfirmed, setAuthConfirmed] = useState(false);
  const [authNote, setAuthNote] = useState('');

  const [analysis, setAnalysis] = useState<PageAnalysis | null>(null);
  const [fields, setFields] = useState<ExtractionField[]>([]);
  const [previewRecords, setPreviewRecords] = useState<Record<string, unknown>[]>([]);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [activeTab, setActiveTab] = useState<'summary' | 'structure' | 'media' | 'structured'>(
    'summary',
  );

  const handleInspectDomain = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setBusy(true);
    try {
      const { data } = await api.post<InspectionResponse>('/websites/inspect', {
        url: targetUrl.trim(),
      });
      setInspection(data);
      setTosChecked(Boolean(data.website.tosChecked));
      setAuthConfirmed(Boolean(data.website.userAuthorizationConfirmed));
      if (data.website.adapterCategory === 'inspection_only') {
        setAdapterName('InspectionOnlyAdapter');
      } else if (data.website.adapterCategory === 'movie_catalogue') {
        setAdapterName('MovieCatalogueAdapter');
      }
      if (!name.trim()) {
        setName(`${data.website.hostname} Scraping Project`);
      }
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmAuthorization = async () => {
    if (!inspection) return;
    setErrorMsg('');
    setInfoMsg('');
    setBusy(true);
    try {
      await api.post(`/websites/${inspection.website._id}/authorize`, {
        userAuthorizationConfirmed: authConfirmed,
        tosChecked,
        authorizationNote: authNote,
        approvalStatus: authConfirmed && tosChecked ? 'approved' : 'inspection_only',
      });
      const refreshed = await api.post<InspectionResponse>('/websites/inspect', {
        url: targetUrl.trim(),
      });
      setInspection(refreshed.data);
      setInfoMsg('Domain authorization and compliance settings saved.');
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAnalyzeWebsite = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      const { data } = await api.post<{ analysis: PageAnalysis }>('/analyzer/analyze', {
        url: targetUrl.trim(),
        adapterName,
        enginePreference,
      });
      setAnalysis(data.analysis);
      setFields(data.analysis.detectedFields ?? []);
      setStep(2);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewExtraction = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      const { data } = await api.post<{ records: Record<string, unknown>[] }>(
        '/analyzer/preview-extract',
        {
          url: targetUrl.trim(),
          adapterName,
          enginePreference,
          fields,
        },
      );
      setPreviewRecords(data.records);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateProject = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      const { data } = await api.post('/projects', {
        name: name.trim() || `${inspection?.website.hostname ?? 'Scraping'} Project`,
        description,
        targetUrl: targetUrl.trim(),
        adapterName,
        enginePreference,
        extractionFields: fields,
        aiExtractionEnabled: aiEnabled,
      });
      setActiveProjectId(data.project._id);
      navigate('/urls');
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const addCustomField = () => {
    setFields((prev) => [
      ...prev,
      {
        key: `customField${prev.length + 1}`,
        label: `Custom Field ${prev.length + 1}`,
        selector: '',
        multiple: false,
        valueType: 'string',
        required: false,
        enabled: true,
      },
    ]);
  };

  const updateField = (idx: number, patch: Partial<ExtractionField>) => {
    setFields((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">New Scraping Project</h1>
          <p className="text-sm text-zinc-400">
            Compliance verification, structural page analysis, and selector configuration.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {[
            { n: 1, title: '1. URL & Compliance' },
            { n: 2, title: '2. Page Analysis' },
            { n: 3, title: '3. Field Mapping' },
          ].map((item) => (
            <button
              key={item.n}
              type="button"
              onClick={() => {
                if (item.n === 1 || (item.n >= 2 && analysis)) setStep(item.n as 1 | 2 | 3);
              }}
              className={`rounded-md px-3 py-1.5 font-medium border transition-colors ${
                step === item.n
                  ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-300'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400'
              }`}
            >
              {item.title}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {infoMsg && (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{infoMsg}</span>
        </div>
      )}

      {step === 1 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Step 1: Target Website &amp; Adapter Selection</CardTitle>
              <CardDescription>
                Validate URL format, SSRF boundaries, robots.txt, and domain authorization before crawling.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="projectName">Project Name</Label>
                  <Input
                    id="projectName"
                    placeholder="Authorized Website Scraper"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="adapterSelect">Website Adapter</Label>
                  <Select
                    id="adapterSelect"
                    value={adapterName}
                    onChange={(e) => setAdapterName(e.target.value)}
                  >
                    <option value="GenericWebsiteAdapter">GenericWebsiteAdapter (General Web)</option>
                    <option value="CustomWebsiteAdapter">CustomWebsiteAdapter</option>
                    <option value="MovieCatalogueAdapter">MovieCatalogueAdapter</option>
                    <option value="InspectionOnlyAdapter">InspectionOnlyAdapter (Read-Only)</option>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="targetUrl">Target Website URL</Label>
                <div className="flex gap-2">
                  <Input
                    id="targetUrl"
                    placeholder="https://example.com or http://127.0.0.1:4175/catalogue"
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                  />
                  <Button
                    type="button"
                    onClick={handleInspectDomain}
                    disabled={busy || !targetUrl.trim()}
                  >
                    <ScanSearch className="h-4 w-4" />
                    {busy ? 'Checking...' : 'Check Compliance'}
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="enginePref">Extraction Engine</Label>
                  <Select
                    id="enginePref"
                    value={enginePreference}
                    onChange={(e) => setEnginePreference(e.target.value as EngineType)}
                  >
                    <option value="auto">Auto (Cheerio first, Playwright fallback)</option>
                    <option value="cheerio">Cheerio (Fast Static HTML)</option>
                    <option value="playwright">Playwright (JS-Rendered Pages)</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="projDesc">Description (optional)</Label>
                  <Input
                    id="projDesc"
                    placeholder="Catalogue metadata fields only"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-950/80 p-3">
                <div>
                  <p className="text-xs font-medium text-zinc-200">
                    Optional AI Fallback Extraction
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    DOM extraction stays primary; AI runs only if DOM fields are insufficient.
                  </p>
                </div>
                <Switch checked={aiEnabled} onCheckedChange={setAiEnabled} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Compliance &amp; Authorization Gate</CardTitle>
              <CardDescription>Required before automated extraction</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!inspection ? (
                <div className="rounded-md border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                  Enter a URL and click &ldquo;Check Compliance&rdquo; to inspect{' '}
                  <code>robots.txt</code> and authorization status.
                </div>
              ) : (
                <>
                  <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-950 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Hostname</span>
                      <span className="font-mono text-zinc-100">{inspection.website.hostname}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">robots.txt</span>
                      <Badge
                        variant={
                          inspection.website.robotsTxtStatus === 'disallowed'
                            ? 'destructive'
                            : inspection.website.robotsTxtStatus === 'allowed'
                              ? 'success'
                              : 'warning'
                        }
                      >
                        {inspection.website.robotsTxtStatus}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Crawl Interval</span>
                      <span className="font-mono">{inspection.website.robotsCrawlDelayMs}ms</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Execution Status</span>
                      <Badge variant={inspection.canAutomate ? 'success' : 'warning'}>
                        {inspection.website.approvalStatus}
                      </Badge>
                    </div>
                  </div>

                  {inspection.restrictedRule?.lockedInspectionOnly ? (
                    <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <Lock className="h-3.5 w-3.5" />
                        Inspection / Demo Mode Locked
                      </div>
                      <p>{inspection.restrictedRule.reason}</p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="w-full"
                        onClick={handleAnalyzeWebsite}
                        disabled={busy}
                      >
                        View Inspection Mode Schema
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <label className="flex items-start gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-0.5 rounded border-zinc-700 bg-zinc-900"
                          checked={tosChecked}
                          onChange={(e) => setTosChecked(e.target.checked)}
                        />
                        <span>
                          I checked applicable Terms of Service and confirm no CAPTCHA, DRM, or
                          stream extraction is requested.
                        </span>
                      </label>

                      <label className="flex items-start gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-0.5 rounded border-zinc-700 bg-zinc-900"
                          checked={authConfirmed}
                          onChange={(e) => setAuthConfirmed(e.target.checked)}
                        />
                        <span>
                          I confirm explicit authorization to automate access to{' '}
                          <strong className="text-zinc-100">{inspection.website.hostname}</strong>.
                        </span>
                      </label>

                      <Input
                        placeholder="Authorization reference / note"
                        value={authNote}
                        onChange={(e) => setAuthNote(e.target.value)}
                      />

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="w-full"
                        disabled={busy || !tosChecked || !authConfirmed}
                        onClick={handleConfirmAuthorization}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Save Domain Authorization
                      </Button>

                      {inspection.canAutomate ? (
                        <Button
                          type="button"
                          className="w-full"
                          disabled={busy}
                          onClick={handleAnalyzeWebsite}
                        >
                          Proceed to Step 2: Analyze Page
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      ) : (
                        <div className="rounded-md border border-zinc-800 bg-zinc-950 p-2.5 text-[11px] text-zinc-400 space-y-1">
                          <div className="flex items-center gap-1 text-amber-400 font-medium">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Pending Compliance Gate
                          </div>
                          {inspection.blockReasons.map((reason) => (
                            <p key={reason}>• {reason}</p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {step === 2 && analysis && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle>Step 2: Website Structure Analysis</CardTitle>
              <CardDescription>
                {analysis.pageTitle || analysis.url} · Engine: {analysis.engineUsed} ·{' '}
                {analysis.cards.length} repeating card patterns detected
              </CardDescription>
            </div>
            <Button onClick={() => setStep(3)}>
              Continue to Step 3: Field Mapping
              <ChevronRight className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {analysis.inspectionWarnings.length > 0 && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                {analysis.inspectionWarnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-b border-zinc-800 pb-2">
              {(['summary', 'structure', 'media', 'structured'] as const).map((tab) => (
                <Button
                  key={tab}
                  size="sm"
                  variant={activeTab === tab ? 'default' : 'ghost'}
                  onClick={() => setActiveTab(tab)}
                >
                  {tab === 'summary' && 'Summary & Meta'}
                  {tab === 'structure' && 'Headings, Cards & Tables'}
                  {tab === 'media' && `Links (${analysis.links.length}) & Images (${analysis.images.length})`}
                  {tab === 'structured' && 'JSON-LD / OpenGraph / Data Attrs'}
                </Button>
              ))}
            </div>

            {activeTab === 'summary' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                <div className="rounded-md border border-zinc-800 bg-zinc-950 p-4 space-y-2">
                  <p className="text-zinc-400">Page Title</p>
                  <p className="text-sm font-medium text-zinc-100">{analysis.pageTitle || '—'}</p>
                  <p className="text-zinc-400 pt-2">Meta Description</p>
                  <p className="text-zinc-300">{analysis.metaDescription || '—'}</p>
                </div>
                <div className="rounded-md border border-zinc-800 bg-zinc-950 p-4 space-y-2">
                  <p className="text-zinc-400">Pagination Detection</p>
                  <p className="text-zinc-100">
                    {analysis.pagination.detected
                      ? `Detected (${analysis.pagination.type}): ${analysis.pagination.selectors.join(', ')}`
                      : 'No pagination controls detected'}
                  </p>
                  <p className="text-zinc-400 pt-2">Available data-* attributes</p>
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.dataAttributes.length === 0 ? (
                      <span className="text-zinc-500">None detected</span>
                    ) : (
                      analysis.dataAttributes.map((attr) => (
                        <Badge key={attr} variant="secondary" className="font-mono">
                          {attr}
                        </Badge>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'structure' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                <div className="rounded-md border border-zinc-800 bg-zinc-950 p-4 space-y-2">
                  <p className="font-semibold text-zinc-200">Repeating Cards ({analysis.cards.length})</p>
                  {analysis.cards.length === 0 ? (
                    <p className="text-zinc-500">No repeating card groups detected.</p>
                  ) : (
                    analysis.cards.map((card) => (
                      <div key={card.selector} className="border-t border-zinc-800 pt-2">
                        <p className="font-mono text-indigo-300">
                          {card.selector} ({card.itemCount} items)
                        </p>
                        <p className="text-zinc-400 truncate">{card.sampleText}</p>
                      </div>
                    ))
                  )}
                </div>
                <div className="rounded-md border border-zinc-800 bg-zinc-950 p-4 space-y-2">
                  <p className="font-semibold text-zinc-200">
                    Headings ({analysis.headings.length}) &amp; Tables ({analysis.tables.length})
                  </p>
                  <div className="max-h-56 overflow-y-auto space-y-1">
                    {analysis.headings.map((h, i) => (
                      <div key={i} className="flex gap-2">
                        <Badge variant="secondary" className="font-mono uppercase">
                          {h.level}
                        </Badge>
                        <span className="text-zinc-300 truncate">{h.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'media' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                <div className="rounded-md border border-zinc-800 bg-zinc-950 p-4 space-y-2 max-h-72 overflow-y-auto">
                  <p className="font-semibold text-zinc-200">Images</p>
                  {analysis.images.map((img, i) => (
                    <div key={i} className="border-t border-zinc-800 pt-2">
                      <p className="font-mono text-zinc-300 truncate">{img.src}</p>
                      <p className="text-zinc-500">
                        alt: {img.alt || '—'} · hint: {img.selectorHint}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="rounded-md border border-zinc-800 bg-zinc-950 p-4 space-y-2 max-h-72 overflow-y-auto">
                  <p className="font-semibold text-zinc-200">Links</p>
                  {analysis.links.map((lnk, i) => (
                    <div key={i} className="border-t border-zinc-800 pt-2">
                      <p className="text-zinc-200 truncate">{lnk.text || '(No anchor text)'}</p>
                      <p className="font-mono text-zinc-500 truncate">{lnk.href}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'structured' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                <pre className="rounded-md border border-zinc-800 bg-zinc-950 p-4 overflow-auto max-h-72 font-mono text-zinc-300">
                  {JSON.stringify(
                    { openGraph: analysis.openGraph, jsonLd: analysis.jsonLd },
                    null,
                    2,
                  )}
                </pre>
                <pre className="rounded-md border border-zinc-800 bg-zinc-950 p-4 overflow-auto max-h-72 font-mono text-zinc-300">
                  {JSON.stringify({ schemaOrg: analysis.schemaOrg }, null, 2)}
                </pre>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Step 3: Field Detection &amp; CSS Selector Editor</CardTitle>
                <CardDescription>
                  Select, rename, customize CSS selectors/XPath, preview extracted values, and save project.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={addCustomField}>
                  <Plus className="h-3.5 w-3.5" />
                  Add Custom Field
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busy || Boolean(inspection?.restrictedRule?.lockedInspectionOnly)}
                  onClick={handlePreviewExtraction}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Preview Extracted Values
                </Button>
                <Button type="button" size="sm" disabled={busy} onClick={handleCreateProject}>
                  Save Scraping Project
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {fields.map((field, idx) => (
                <div
                  key={`${field.key}-${idx}`}
                  className="grid grid-cols-1 gap-2 rounded-md border border-zinc-800 bg-zinc-950 p-3 md:grid-cols-12 items-center"
                >
                  <div className="md:col-span-1 flex items-center gap-2">
                    <Switch
                      checked={field.enabled}
                      onCheckedChange={(checked) => updateField(idx, { enabled: checked })}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Input
                      value={field.label}
                      placeholder="Label"
                      onChange={(e) => updateField(idx, { label: e.target.value })}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Input
                      className="font-mono text-xs"
                      value={field.key}
                      placeholder="key"
                      onChange={(e) => updateField(idx, { key: e.target.value })}
                    />
                  </div>
                  <div className="md:col-span-4">
                    <Input
                      className="font-mono text-xs"
                      value={field.selector}
                      placeholder="CSS selector (e.g. .movie-title)"
                      onChange={(e) => updateField(idx, { selector: e.target.value })}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Select
                      value={field.valueType}
                      onChange={(e) =>
                        updateField(idx, {
                          valueType: e.target.value as ExtractionField['valueType'],
                        })
                      }
                    >
                      <option value="string">string</option>
                      <option value="number">number</option>
                      <option value="string[]">string[]</option>
                      <option value="url">url</option>
                    </Select>
                  </div>
                  <div className="md:col-span-1 flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setFields((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4 text-zinc-400 hover:text-red-400" />
                    </Button>
                  </div>
                  {field.sampleValue && (
                    <div className="md:col-span-12 text-[11px] text-zinc-400 font-mono truncate pl-1">
                      Sample: {field.sampleValue}
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          {previewRecords.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Live Extraction Preview ({previewRecords.length} records)</CardTitle>
              </CardHeader>
              <CardContent>
                <pre className="rounded-md border border-zinc-800 bg-zinc-950 p-4 text-xs font-mono text-zinc-300 overflow-auto max-h-80">
                  {JSON.stringify(previewRecords, null, 2)}
                </pre>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
