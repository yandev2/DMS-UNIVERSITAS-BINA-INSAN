import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AUDIT_LOG_PERMISSIONS,
  BORANG_VIEW_PERMISSIONS,
  EXPORT_CENTER_PERMISSIONS,
  PERMISSIONS,
  RESEARCH_PERMIT_VIEW_PERMISSIONS,
  SYSTEM_MAINTENANCE_PERMISSIONS,
} from '@dms/shared';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import {
  Archive,
  Building2,
  CalendarDays,
  ChevronDown,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  FolderKanban,
  History,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Monitor,
  Moon,
  Newspaper,
  Server,
  Settings,
  ShieldCheck,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCurrentUserQuery, useLogoutMutation } from '@/features/auth/api';
import { resolveApiMediaUrl, usePublicLandingQuery } from '@/features/posts/api';
import { applyThemePreference, readStoredTheme, type ThemePreference } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { NotificationBell } from './notification-bell';

interface NavItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  badge?: string;
  superAdminOnly?: boolean;
  requiredPermissions?: readonly string[];
}

interface NavGroup {
  id: string;
  label: string;
  items: readonly NavItem[];
}

const TOP_NAV_ITEM: NavItem = {
  label: 'Dashboard',
  to: '/admin',
  icon: LayoutDashboard,
};

const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'arsip-persuratan',
    label: 'Arsip & Persuratan',
    items: [
      {
        label: 'E-Arsip Dokumen',
        to: '/admin/documents',
        icon: FileText,
        requiredPermissions: ['view_any:document', 'view:document'],
      },
      {
        label: 'Surat Masuk & Keluar',
        to: '/admin/letters',
        icon: Mail,
        requiredPermissions: [
          'view_any:incoming_letter',
          'view:incoming_letter',
          'view_any:outgoing_letter',
          'view:outgoing_letter',
          PERMISSIONS.LETTER_MANAGE_CENTRAL,
        ],
      },
      {
        label: 'Izin Penelitian',
        to: '/admin/research-permits',
        icon: FileCheck2,
        requiredPermissions: RESEARCH_PERMIT_VIEW_PERMISSIONS,
      },
    ],
  },
  {
    id: 'akreditasi-publikasi',
    label: 'Akreditasi & Publikasi',
    items: [
      {
        label: 'Bank Data Borang',
        to: '/admin/borang',
        icon: Archive,
        requiredPermissions: BORANG_VIEW_PERMISSIONS,
      },
      {
        label: 'Berita & Informasi',
        to: '/admin/posts',
        icon: Newspaper,
        requiredPermissions: [
          'view_any:post',
          'view:post',
          PERMISSIONS.POST_MODERATE,
          PERMISSIONS.CMS_MANAGE_LANDING_PAGE,
        ],
      },
    ],
  },
  {
    id: 'data-master',
    label: 'Data Master & Organisasi',
    items: [
      {
        label: 'Struktur Unit',
        to: '/admin/units',
        icon: Building2,
        requiredPermissions: ['view_any:unit'],
      },
      {
        label: 'Pegawai & Akun',
        to: '/admin/users',
        icon: Users,
        requiredPermissions: ['view_any:user'],
      },
      {
        label: 'Hak Akses & Role',
        to: '/admin/roles',
        icon: ShieldCheck,
        requiredPermissions: ['view_any:role'],
      },
      {
        label: 'Kategori & Persetujuan',
        to: '/admin/categories',
        icon: FolderKanban,
        requiredPermissions: ['create:document_category', 'update:document_category'],
      },
      {
        label: 'Tahun & Akreditasi',
        to: '/admin/master',
        icon: CalendarDays,
        requiredPermissions: ['create:academic_year', 'create:accreditation_criterion'],
      },
    ],
  },
  {
    id: 'laporan-sistem',
    label: 'Laporan & Sistem',
    items: [
      {
        label: 'Ekspor & Unduh Massal',
        to: '/admin/exports',
        icon: Download,
        requiredPermissions: EXPORT_CENTER_PERMISSIONS,
      },
      {
        label: 'Riwayat Aktivitas',
        to: '/admin/audit-logs',
        icon: History,
        requiredPermissions: AUDIT_LOG_PERMISSIONS,
      },
      {
        label: 'Sistem & Backup',
        to: '/admin/system',
        icon: Server,
        requiredPermissions: SYSTEM_MAINTENANCE_PERMISSIONS,
      },
    ],
  },
];

export interface AdminShellProps {
  children: ReactNode;
}

export function AdminShell({ children }: AdminShellProps) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const meQuery = useCurrentUserQuery();
  const logoutMutation = useLogoutMutation();

  const isNavItemActive = (to: string): boolean => {
    const cleanPath = pathname.replace(/\/+$/, '') || '/';
    const cleanTo = to.replace(/\/+$/, '') || '/';
    if (cleanTo === '/admin') {
      return cleanPath === '/admin';
    }
    return cleanPath === cleanTo || cleanPath.startsWith(`${cleanTo}/`);
  };

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };
  const [themePanelOpen, setThemePanelOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>('system');
  const [systemDark, setSystemDark] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const saved = sessionStorage.getItem('dms_sidebar_scroll');
    if (saved) {
      const top = Number(saved);
      if (Number.isFinite(top) && top > 0) {
        el.scrollTop = top;
      }
    }
  }, []);

  useEffect(() => {
    setTheme(readStoredTheme());
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(media.matches);

    const handleMedia = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'color-scheme') {
        const synced = readStoredTheme();
        setTheme(synced);
        applyThemePreference(synced);
      }
    };

    media.addEventListener('change', handleMedia);
    window.addEventListener('storage', handleStorage);
    return () => {
      media.removeEventListener('change', handleMedia);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useEffect(() => {
    if (!userMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
        setThemePanelOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setUserMenuOpen(false);
        setThemePanelOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [userMenuOpen]);

  useEffect(() => {
    if (!meQuery.isPending && !meQuery.isFetching && meQuery.data === null) {
      void navigate({ to: '/login' });
    }
  }, [meQuery.isPending, meQuery.isFetching, meQuery.data, navigate]);

  const handleThemeChange = (next: ThemePreference) => {
    setTheme(next);
    applyThemePreference(next);
  };

  const isDark = theme === 'dark' || (theme === 'system' && systemDark);

  const handleToggleDarkMode = () => {
    handleThemeChange(isDark ? 'light' : 'dark');
  };

  const handleLogout = async () => {
    setUserMenuOpen(false);
    await logoutMutation.mutateAsync();
    await navigate({ to: '/login' });
  };

  const user = meQuery.data;
  const userInitials = (user?.name ?? 'U')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const landingQuery = usePublicLandingQuery();
  const cmsSettings = landingQuery.data?.settings;
  const brandLogoUrl = resolveApiMediaUrl(cmsSettings?.universityLogoUrl);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <aside
        aria-label="Navigasi Panel Admin"
        className={cn(
          'fixed inset-y-0 left-0 z-30 flex w-64 flex-col border-r border-border bg-card transition-transform duration-200 lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-border px-4">
          <Link
            to="/admin"
            className="flex min-w-0 items-center gap-2 font-semibold tracking-tight"
          >
            {brandLogoUrl ? (
              <img
                src={brandLogoUrl}
                alt={`Logo ${cmsSettings?.universityName ?? 'DMS UNIVBI'}`}
                className="h-8 w-8 shrink-0 rounded object-contain"
              />
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
                {cmsSettings?.universityAcronym?.slice(0, 2).toUpperCase() ?? 'BI'}
              </span>
            )}
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-semibold">
                {cmsSettings?.systemName?.trim() || 'DMS UNIVBI'}
              </div>
              <div className="truncate text-[11px] font-normal text-muted-foreground">
                {cmsSettings?.systemTagline?.trim() || 'e-Arsip & Persuratan'}
              </div>
            </div>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Tutup menu navigasi"
            onClick={() => setSidebarOpen(false)}
          >
            <X />
          </Button>
        </div>

        <nav
          ref={navRef}
          onScroll={(e) => {
            sessionStorage.setItem('dms_sidebar_scroll', String(e.currentTarget.scrollTop));
          }}
          className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 py-3"
        >
          {/* Menu Utama: Dashboard */}
          <div>
            {(() => {
              const TopIcon = TOP_NAV_ITEM.icon;
              const active = isNavItemActive(TOP_NAV_ITEM.to);
              return (
                <Link
                  to={TOP_NAV_ITEM.to}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setSidebarOpen(false)}
                  className={cn(
                    'flex items-center justify-between rounded-lg border px-2.5 py-2 text-[13px] transition-colors',
                    active
                      ? 'border-primary bg-primary font-semibold text-primary-foreground shadow-sm shadow-primary/25'
                      : 'border-transparent font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <TopIcon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        active ? 'text-primary-foreground' : 'text-muted-foreground',
                      )}
                    />
                    <span>{TOP_NAV_ITEM.label}</span>
                  </span>
                </Link>
              );
            })()}
          </div>

          {/* Grup Navigasi */}
          {NAV_GROUPS.map((group) => {
            const isSuper = Boolean(meQuery.data?.roles.includes('super_admin'));
            const perms = meQuery.data?.permissions ?? [];
            const visibleItems = group.items.filter((item) => {
              if (item.superAdminOnly) return isSuper;
              if (isSuper) return true;
              if (!item.requiredPermissions || item.requiredPermissions.length === 0) return true;
              return item.requiredPermissions.some((p) => perms.includes(p));
            });
            if (visibleItems.length === 0) return null;

            const isCollapsed = Boolean(collapsedGroups[group.id]);
            return (
              <div key={group.id} className="space-y-1">
                <button
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleGroup(group.id)}
                  className="flex w-full items-center justify-between px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground/80 transition-colors hover:text-foreground"
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={cn(
                      'h-3.5 w-3.5 transition-transform duration-150',
                      isCollapsed ? '-rotate-90' : 'rotate-0',
                    )}
                  />
                </button>

                {!isCollapsed ? (
                  <div className="space-y-0.5">
                    {visibleItems.map((item) => {
                      const Icon = item.icon;
                      const active = isNavItemActive(item.to);
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          aria-current={active ? 'page' : undefined}
                          onClick={() => setSidebarOpen(false)}
                          className={cn(
                            'flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[13px] transition-colors',
                            active
                              ? 'border-primary bg-primary font-semibold text-primary-foreground shadow-sm shadow-primary/25'
                              : 'border-transparent font-normal text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              className={cn(
                                'h-3.5 w-3.5 shrink-0',
                                active ? 'text-primary-foreground' : 'text-muted-foreground',
                              )}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.badge ? (
                            <span
                              className={cn(
                                'rounded px-1.5 py-0.5 text-[10px] font-medium',
                                active
                                  ? 'bg-white/20 text-white'
                                  : 'bg-muted text-muted-foreground',
                              )}
                            >
                              {item.badge}
                            </span>
                          ) : null}
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>
      </aside>

      {sidebarOpen ? (
        <button
          type="button"
          aria-label="Tutup overlay navigasi"
          className="fixed inset-0 z-20 bg-scrim/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-border bg-card/90 px-4 backdrop-blur-sm lg:px-6">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Buka menu navigasi"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu />
            </Button>
            <span className="text-sm font-medium text-muted-foreground">
              Panel Operasional Universitas Bina Insan
            </span>
          </div>

          <div className="flex items-center gap-2">
            {user && user.shortcuts.length > 0 ? (
              <div className="hidden items-center gap-1.5 md:flex">
                {user.shortcuts.slice(0, 3).map((s) => (
                  <a
                    key={s.id}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border/80 bg-background/60 px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
                  >
                    <span>{s.title}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ))}
              </div>
            ) : null}

            {/* Tombol Toggle Mode Gelap / Terang */}
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-10 w-10 rounded-lg border-border/80 bg-background/60 text-muted-foreground hover:text-foreground"
              aria-label={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
              title={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
              onClick={handleToggleDarkMode}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            <NotificationBell />

            {/* Dropdown Menu Akun Pengguna */}
            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                onClick={() => {
                  setUserMenuOpen((prev) => !prev);
                  if (userMenuOpen) setThemePanelOpen(false);
                }}
                className={cn(
                  'flex h-10 items-center gap-2.5 rounded-lg border px-2.5 text-left transition-colors',
                  userMenuOpen
                    ? 'border-primary/40 bg-primary/10'
                    : 'border-border/80 bg-background/60 hover:bg-accent/60',
                )}
              >
                <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/15 text-xs font-semibold text-primary">
                  {userInitials}
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-xs bg-success ring-2 ring-card"
                  />
                </span>
                <div className="hidden min-w-0 max-w-[150px] sm:block">
                  <div className="truncate text-xs font-semibold leading-tight text-foreground">
                    {user?.name ?? 'Memuat...'}
                  </div>
                  <div className="truncate text-[10px] leading-tight text-muted-foreground">
                    {user?.unit?.code ?? '-'} • {user?.roles[0] ?? '-'}
                  </div>
                </div>
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
                    userMenuOpen && 'rotate-180 text-primary',
                  )}
                />
              </button>

              {userMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Menu akun pengguna"
                  className="dms-animate-popover absolute right-0 top-full z-50 mt-2 w-64 origin-top-right rounded-xl border border-border bg-card p-1.5 shadow-lg"
                >
                  {/* Header Profil */}
                  <div className="flex items-center gap-2.5 px-2.5 py-2">
                    <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-xs font-bold text-primary">
                      {userInitials}
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-xs bg-success ring-2 ring-card"
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-foreground">
                        {user?.name ?? 'Memuat...'}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {user?.unit?.code ?? '-'} • {user?.roles.join(', ') || '-'}
                      </div>
                    </div>
                  </div>

                  <div className="my-1.5 h-px bg-border" />

                  {/* Item Navigasi Profil & Preferensi */}
                  <div className="space-y-0.5">
                    <Link
                      to="/admin/profile"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setThemePanelOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                    >
                      <User className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span>Lihat Profil</span>
                    </Link>

                    <button
                      type="button"
                      role="menuitem"
                      aria-expanded={themePanelOpen}
                      onClick={() => setThemePanelOpen((prev) => !prev)}
                      className={cn(
                        'flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors',
                        themePanelOpen
                          ? 'bg-primary/10 text-primary'
                          : 'text-foreground hover:bg-primary/10 hover:text-primary',
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <Settings className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span>Preferensi Tampilan</span>
                      </span>
                      <ChevronDown
                        className={cn(
                          'h-3.5 w-3.5 text-muted-foreground transition-transform',
                          themePanelOpen && 'rotate-180 text-primary',
                        )}
                      />
                    </button>

                    {themePanelOpen ? (
                      <div className="mx-1 mt-1 rounded-lg border border-border bg-muted/30 p-1.5">
                        <div
                          className="grid grid-cols-3 gap-1"
                          role="group"
                          aria-label="Pilih tema warna"
                        >
                          {(
                            [
                              { value: 'system', label: 'Sistem', Icon: Monitor },
                              { value: 'light', label: 'Terang', Icon: Sun },
                              { value: 'dark', label: 'Gelap', Icon: Moon },
                            ] as const
                          ).map(({ value, label, Icon }) => (
                            <button
                              key={value}
                              type="button"
                              aria-pressed={theme === value}
                              onClick={() => handleThemeChange(value)}
                              className={cn(
                                'flex flex-col items-center justify-center gap-0.5 rounded-md py-1.5 text-[11px] font-medium transition-colors',
                                theme === value
                                  ? 'bg-primary text-primary-foreground shadow-2xs'
                                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                              )}
                            >
                              <Icon className="h-3.5 w-3.5" />
                              <span>{label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {user ? (
                    <>
                      <div className="my-1.5 h-px bg-border" />
                      <button
                        type="button"
                        role="menuitem"
                        disabled={logoutMutation.isPending}
                        onClick={() => void handleLogout()}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
                      >
                        <LogOut className="h-4 w-4 shrink-0" />
                        <span>Keluar</span>
                      </button>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
          {meQuery.isPending ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Memeriksa sesi autentikasi...
            </div>
          ) : user ? (
            children
          ) : null}
        </main>
      </div>
    </div>
  );
}
