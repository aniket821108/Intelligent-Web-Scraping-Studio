import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Bot,
  Database,
  Download,
  FolderPlus,
  History,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  PlaySquare,
  ScanSearch,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/utils/cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/projects/new', label: 'New Scraping Project', icon: FolderPlus },
  { to: '/analyzer', label: 'Website Analyzer', icon: ScanSearch },
  { to: '/urls', label: 'URL Manager', icon: Link2 },
  { to: '/jobs', label: 'Scraping Jobs', icon: PlaySquare },
  { to: '/monitor', label: 'Live Monitor', icon: Activity },
  { to: '/data', label: 'Extracted Data', icon: Database },
  { to: '/exports', label: 'Export Center', icon: Download },
  { to: '/history', label: 'Scraping History', icon: History },
  { to: '/ai', label: 'AI Configuration', icon: Bot },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function StudioLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: async () => {
      const { data } = await api.get('/health');
      return data as {
        status: string;
        services: {
          mongodb: { connected: boolean; state: string };
          redis: { connected: boolean; status: string };
        };
      };
    },
    refetchInterval: 20_000,
  });

  const mongoOk = healthQuery.data?.services?.mongodb?.connected;
  const redisOk = healthQuery.data?.services?.redis?.connected;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0b0b0e] border-r border-zinc-800/80">
      <div className="flex h-14 items-center gap-2.5 px-4 border-b border-zinc-800/80">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-indigo-600/20 border border-indigo-500/30 text-indigo-400">
          <ShieldCheck className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold tracking-tight text-zinc-100 truncate">
            Scraping Studio
          </p>
          <p className="text-[11px] text-zinc-500 truncate">Compliance-First Engine</p>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] font-medium transition-colors',
                  isActive
                    ? 'bg-zinc-800/90 text-white shadow-sm'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200',
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-zinc-800/80 p-3 space-y-2.5">
        <div className="rounded-md bg-zinc-950/90 border border-zinc-800/80 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-400">MongoDB</span>
            <Badge variant={mongoOk ? 'success' : 'destructive'}>
              {mongoOk ? 'Connected' : 'Offline'}
            </Badge>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-400">Redis / BullMQ</span>
            <Badge variant={redisOk ? 'success' : 'warning'}>
              {redisOk ? 'Ready' : 'Standby'}
            </Badge>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="text-xs font-medium text-zinc-200 truncate">{user?.name}</p>
            <p className="text-[11px] text-zinc-500 truncate">{user?.email}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            title="Sign out"
            onClick={() => {
              logout();
              navigate('/login');
            }}
          >
            <LogOut className="h-4 w-4 text-zinc-400" />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-64 max-w-[85vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3.5 rounded p-1 text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-zinc-800/80 bg-[#09090b]/90 px-4 lg:px-6 backdrop-blur">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
              <span>SSRF &amp; Compliance Guard Active</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="hidden sm:inline-flex font-mono">
              Adapters: General &amp; Custom
            </Badge>
            <Button size="sm" onClick={() => navigate('/projects/new')}>
              <FolderPlus className="h-3.5 w-3.5" />
              New Project
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
