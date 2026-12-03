import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AuthPage from '@/pages/AuthPage';
import OverviewPage from '@/pages/OverviewPage';
import StudioLayout from '@/layouts/StudioLayout';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';

vi.mock('@/services/api', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/services/api')>();
  return {
    ...mod,
    api: {
      ...mod.api,
      get: vi.fn(),
      post: vi.fn(),
    },
  };
});

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Client Studio UI Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      token: 'test-token',
      user: {
        id: '1',
        email: 'admin@scrapingstudio.local',
        name: 'Studio Architect',
        role: 'admin',
      },
      activeProjectId: null,
    });
  });

  it('renders AuthPage login view with fill demo button', () => {
    renderWithProviders(<AuthPage />);
    expect(screen.getByText('Intelligent Web Scraping Studio')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Fill Seeded Admin/i })).toBeInTheDocument();
  });

  it('renders StudioLayout with all 11 required sidebar navigation sections', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        status: 'ok',
        services: {
          mongodb: { connected: true, state: 'connected' },
          redis: { connected: false, status: 'standby' },
        },
      },
    });

    renderWithProviders(<StudioLayout />);
    const expectedLinks = [
      'Overview',
      'New Scraping Project',
      'Website Analyzer',
      'URL Manager',
      'Scraping Jobs',
      'Live Monitor',
      'Extracted Data',
      'Export Center',
      'Scraping History',
      'AI Configuration',
      'Settings',
    ];
    for (const label of expectedLinks) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('renders OverviewPage statistics from backend API', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        metrics: {
          totalProjects: 4,
          totalUrlsSubmitted: 48,
          successfullyProcessedUrls: 42,
          failedUrls: 2,
          totalRecordsExtracted: 120,
          activeScrapingJobs: 1,
        },
        jobStatusDistribution: [{ status: 'completed', count: 3 }],
        extractionTrends: [{ date: '2026-12-01', records: 12 }],
        recentActivity: [],
        recentProjects: [],
      },
    });

    renderWithProviders(<OverviewPage />);
    await waitFor(() => {
      expect(screen.getByText('120')).toBeInTheDocument();
    });
    expect(screen.getByText('48')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
  });
});
