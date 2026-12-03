import { Navigate, Route, Routes } from 'react-router-dom';
import StudioLayout from '@/layouts/StudioLayout';
import AiConfigPage from '@/pages/AiConfigPage';
import AuthPage from '@/pages/AuthPage';
import ExportCenterPage from '@/pages/ExportCenterPage';
import ExtractedDataPage from '@/pages/ExtractedDataPage';
import LiveMonitorPage from '@/pages/LiveMonitorPage';
import NewProjectPage from '@/pages/NewProjectPage';
import OverviewPage from '@/pages/OverviewPage';
import ScrapingHistoryPage from '@/pages/ScrapingHistoryPage';
import ScrapingJobsPage from '@/pages/ScrapingJobsPage';
import SettingsPage from '@/pages/SettingsPage';
import UrlManagerPage from '@/pages/UrlManagerPage';
import WebsiteAnalyzerPage from '@/pages/WebsiteAnalyzerPage';
import { useAuthStore } from '@/store/authStore';

function ProtectedShell() {
  const token = useAuthStore((s) => s.token);
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <StudioLayout />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage />} />
      <Route element={<ProtectedShell />}>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/projects/new" element={<NewProjectPage />} />
        <Route path="/analyzer" element={<WebsiteAnalyzerPage />} />
        <Route path="/urls" element={<UrlManagerPage />} />
        <Route path="/jobs" element={<ScrapingJobsPage />} />
        <Route path="/monitor" element={<LiveMonitorPage />} />
        <Route path="/data" element={<ExtractedDataPage />} />
        <Route path="/exports" element={<ExportCenterPage />} />
        <Route path="/history" element={<ScrapingHistoryPage />} />
        <Route path="/ai" element={<AiConfigPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
