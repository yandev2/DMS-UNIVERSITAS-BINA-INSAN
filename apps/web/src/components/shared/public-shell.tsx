import { useEffect, useState, type ReactNode } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import { LogIn, Mail, MapPin, Menu, Moon, Phone, Sun, X } from 'lucide-react';
import { resolveApiMediaUrl, usePublicLandingQuery } from '@/features/posts/api';
import { applyThemePreference, readStoredTheme, type ThemePreference } from '@/lib/theme';
import { cn } from '@/lib/utils';

export interface PublicShellProps {
  children: ReactNode;
  /** Konten sub-bar opsional tepat di bawah header utama (mis. breadcrumb berita). */
  subHeader?: ReactNode;
}

function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

/**
 * Kerangka halaman publik terpusat (Header + Footer) yang seluruh kontennya
 * (logo, nama institusi, nama sistem, tagline, kontak, media sosial, kredit
 * pengembang, dan hak cipta) diambil secara dinamis dari CMS Landing Page.
 */
export function PublicShell({ children, subHeader }: PublicShellProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const landingQuery = usePublicLandingQuery();
  const settings = landingQuery.data?.settings;

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>('system');
  const [systemDark, setSystemDark] = useState(false);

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
    setMobileMenuOpen(false);
  }, [pathname]);

  const isDark = theme === 'dark' || (theme === 'system' && systemDark);

  const handleToggleTheme = () => {
    const next: ThemePreference = isDark ? 'light' : 'dark';
    setTheme(next);
    applyThemePreference(next);
  };

  const logoUrl = resolveApiMediaUrl(settings?.universityLogoUrl);
  const universityName = settings?.universityName ?? 'Universitas Bina Insan';
  const universityAcronym = settings?.universityAcronym ?? 'UNIVBI';
  const systemName = settings?.systemName ?? 'e-Arsip Terpadu & Publikasi Kampus';
  const systemTagline =
    settings?.systemTagline ??
    'Pangkalan Data Naskah Dinas Sah, Akreditasi Borang & Portal Warta Kampus';
  const copyrightText =
    settings?.copyrightText ??
    `© ${new Date().getFullYear()} ${universityName}. Hak Cipta Dilindungi Undang-Undang.`;

  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const isHome = cleanPath === '/';
  const isNews = cleanPath === '/berita' || cleanPath.startsWith('/berita/');

  const socialItems = [
    {
      key: 'instagram',
      label: 'Instagram',
      href: safeExternalUrl(settings?.socialInstagram),
      icon: (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="h-4 w-4 fill-none stroke-current stroke-[1.8]"
        >
          <rect x="2.5" y="2.5" width="19" height="19" rx="5" />
          <circle cx="12" cy="12" r="4.2" />
          <circle cx="17.5" cy="6.5" r="1" className="fill-current stroke-none" />
        </svg>
      ),
    },
    {
      key: 'youtube',
      label: 'YouTube',
      href: safeExternalUrl(settings?.socialYoutube),
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
          <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
        </svg>
      ),
    },
    {
      key: 'facebook',
      label: 'Facebook',
      href: safeExternalUrl(settings?.socialFacebook),
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
          <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z" />
        </svg>
      ),
    },
    {
      key: 'linkedin',
      label: 'LinkedIn',
      href: safeExternalUrl(settings?.socialLinkedin),
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
          <path d="M6.94 5a2 2 0 1 1-4-.002 2 2 0 0 1 4 .002zM7 8.48H3V21h4V8.48zm6.32 0H9.34V21h3.94v-6.57c0-3.66 4.77-4 4.77 0V21H22v-7.93c0-6.17-7.06-5.94-8.72-2.91l.04-1.68z" />
        </svg>
      ),
    },
    {
      key: 'twitter',
      label: 'X / Twitter',
      href: safeExternalUrl(settings?.socialTwitter),
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5 fill-current">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      ),
    },
  ].filter((item): item is typeof item & { href: string } => Boolean(item.href));

  const devWebsiteUrl = safeExternalUrl(settings?.developerWebsite);
  const mapsUrl = safeExternalUrl(settings?.campusMapsUrl);

  const navLinkClass = (active: boolean) =>
    cn(
      'inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out motion-reduce:transition-none',
      active
        ? 'bg-primary/10 font-semibold text-primary shadow-2xs'
        : 'text-muted-foreground hover:-translate-y-0.5 hover:bg-muted/70 hover:text-foreground active:translate-y-0',
    );

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      {/* ==================== HEADER PUBLIK TERPUSAT (DINAMIS CMS) ==================== */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-card/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          {/* Brand Identity */}
          <Link to="/" className="group flex min-w-0 items-center gap-2.5">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={`Logo ${universityName}`}
                className="h-9 w-9 shrink-0 rounded-md object-contain transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none"
              />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-2xs transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none">
                {universityAcronym.slice(0, 2).toUpperCase()}
              </span>
            )}
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-bold tracking-tight text-foreground transition-colors duration-200 group-hover:text-primary">
                {universityName}
              </div>
              <div className="hidden truncate text-[11px] text-muted-foreground sm:block">
                {systemName}
              </div>
            </div>
          </Link>

          {/* Center Desktop Navigation */}
          <nav aria-label="Navigasi Portal Publik" className="hidden items-center gap-1 md:flex">
            <Link to="/" className={navLinkClass(isHome)}>
              Beranda
            </Link>
            <Link to="/" hash="dokumen-publik" className={navLinkClass(false)}>
              Dokumen Publik
            </Link>
            <Link to="/berita" className={navLinkClass(isNews)}>
              Warta &amp; Acara
            </Link>
          </nav>

          {/* Right Controls: Theme Toggle + Portal Staf / Admin + Mobile Menu */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={isDark ? 'Mode Terang' : 'Mode Gelap'}
              className="group inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-all duration-200 ease-out hover:bg-muted hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
            >
              {isDark ? (
                <Sun className="h-4 w-4 transition-transform duration-300 group-hover:rotate-45" />
              ) : (
                <Moon className="h-4 w-4 transition-transform duration-300 group-hover:-rotate-12" />
              )}
            </button>

            <Link
              to="/login"
              className="group hidden h-9 items-center gap-1.5 rounded-lg bg-surface-inverse px-3.5 text-xs font-semibold text-surface-inverse-foreground shadow-xs transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-surface-inverse-elevated hover:shadow-md active:translate-y-0 md:inline-flex dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90 motion-reduce:transition-none"
            >
              <LogIn className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              <span>Portal Staf / Admin</span>
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        {mobileMenuOpen ? (
          <nav
            aria-label="Navigasi Mobile"
            className="dms-animate-popover border-t border-border bg-card px-4 py-3 md:hidden"
          >
            <div className="flex flex-col gap-1">
              <Link to="/" className={navLinkClass(isHome)}>
                Beranda
              </Link>
              <Link
                to="/"
                hash="dokumen-publik"
                onClick={() => setMobileMenuOpen(false)}
                className={navLinkClass(false)}
              >
                Dokumen Publik
              </Link>
              <Link to="/berita" className={navLinkClass(isNews)}>
                Warta &amp; Acara
              </Link>
              <div className="mt-1.5 border-t border-border/70 pt-2.5">
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="group flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-surface-inverse px-3.5 text-xs font-semibold text-surface-inverse-foreground shadow-xs transition-all duration-200 ease-out hover:bg-surface-inverse-elevated active:scale-[0.99] dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90 motion-reduce:transition-none"
                >
                  <LogIn className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                  <span>Masuk — Portal Staf / Admin</span>
                </Link>
              </div>
            </div>
          </nav>
        ) : null}
      </header>

      {/* Optional Contextual Sub-Header (e.g. Breadcrumb) */}
      {subHeader}

      {/* Main Content */}
      <div className="flex-1">{children}</div>

      {/* ==================== FOOTER PUBLIK TERPUSAT (DINAMIS CMS) ==================== */}
      <footer className="mt-auto border-t border-surface-inverse-border bg-surface-inverse text-surface-inverse-muted">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:py-12">
          <div className="grid gap-8 md:grid-cols-12">
            {/* Kolom 1: Identitas Institusi & Kontak */}
            <div className="space-y-4 md:col-span-5">
              <div className="flex items-center gap-3">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt={`Logo ${universityName}`}
                    className="h-10 w-10 shrink-0 rounded-md object-contain"
                  />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
                    {universityAcronym.slice(0, 2).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 leading-tight">
                  <div className="text-sm font-bold text-white">{universityName}</div>
                  <div className="mt-0.5 text-[11px] text-surface-inverse-muted">{systemName}</div>
                </div>
              </div>

              <p className="max-w-sm text-xs leading-relaxed text-surface-inverse-muted">
                {systemTagline}
              </p>

              <div className="space-y-2 text-xs text-surface-inverse-muted">
                {settings?.campusAddress ? (
                  <div className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-surface-inverse-subtle" />
                    {mapsUrl ? (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="transition-colors hover:text-white hover:underline"
                      >
                        {settings.campusAddress}
                      </a>
                    ) : (
                      <span>{settings.campusAddress}</span>
                    )}
                  </div>
                ) : null}

                {settings?.campusPhone ? (
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-surface-inverse-subtle" />
                    <a
                      href={`tel:${settings.campusPhone.replace(/[^\d+]/g, '')}`}
                      className="transition-colors hover:text-white"
                    >
                      {settings.campusPhone}
                    </a>
                  </div>
                ) : null}

                {settings?.campusEmail ? (
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-surface-inverse-subtle" />
                    <a
                      href={`mailto:${settings.campusEmail}`}
                      className="transition-colors hover:text-white"
                    >
                      {settings.campusEmail}
                    </a>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Kolom 2: Tautan Pintas Sistem */}
            <div className="space-y-3 md:col-span-3">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-white">
                Tautan Pintas Sistem
              </h3>
              <ul className="space-y-2 text-xs text-surface-inverse-muted">
                <li>
                  <Link
                    to="/"
                    className="inline-block transition-all duration-200 hover:translate-x-1 hover:text-white"
                  >
                    Beranda Utama
                  </Link>
                </li>
                <li>
                  <Link
                    to="/"
                    hash="dokumen-publik"
                    className="inline-block transition-all duration-200 hover:translate-x-1 hover:text-white"
                  >
                    Daftar Dokumen Publik
                  </Link>
                </li>
                <li>
                  <Link
                    to="/berita"
                    className="inline-block transition-all duration-200 hover:translate-x-1 hover:text-white"
                  >
                    Warta &amp; Dokumentasi Kegiatan
                  </Link>
                </li>
                <li>
                  <Link
                    to="/login"
                    className="inline-block transition-all duration-200 hover:translate-x-1 hover:text-white"
                  >
                    Portal Masuk Staf / Admin
                  </Link>
                </li>
              </ul>
            </div>

            {/* Kolom 3: Media Sosial Resmi */}
            <div className="space-y-3 md:col-span-4">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-white">
                Media Sosial Resmi
              </h3>
              <p className="text-xs leading-relaxed text-surface-inverse-muted">
                Ikuti kanal media sosial resmi {universityName} untuk berita terbaru dan agenda
                kampus.
              </p>
              {socialItems.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {socialItems.map((item) => (
                    <a
                      key={item.key}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={item.label}
                      aria-label={`${item.label} ${universityName}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-surface-inverse-hover/80 bg-surface-inverse-elevated/80 text-surface-inverse-muted transition-all duration-200 ease-out hover:-translate-y-0.5 hover:scale-105 hover:border-surface-inverse-subtle hover:bg-surface-inverse-hover hover:text-surface-inverse-foreground hover:shadow-md motion-reduce:transition-none"
                    >
                      {item.icon}
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-surface-inverse-subtle">
                  Tautan media sosial belum dikonfigurasi pada CMS.
                </p>
              )}
            </div>
          </div>

          {/* Baris Bawah: Kredit Pengembang & Hak Cipta */}
          <div className="mt-10 flex flex-col gap-3 border-t border-surface-inverse-border pt-5 text-[11px] text-surface-inverse-muted sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                Dikembangkan oleh:{' '}
                <strong className="font-bold uppercase text-white">RIAN DINATA</strong>
              </span>
              <span aria-hidden="true">•</span>
              <a
                href="mailto:ryanxxjr@gmail.com"
                className="inline-flex items-center gap-1 text-info transition-colors hover:opacity-85 hover:underline"
              >
                <Mail className="h-3 w-3" />
                <span>ryanxxjr@gmail.com</span>
              </a>
              {devWebsiteUrl ? (
                <>
                  <span aria-hidden="true">•</span>
                  <a
                    href={devWebsiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors hover:text-white hover:underline"
                  >
                    Portofolio / Web
                  </a>
                </>
              ) : null}
            </div>

            <div className="sm:text-right">{copyrightText}</div>
          </div>
        </div>
      </footer>
    </div>
  );
}
