import { useMemo, useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import type { BorangSourceType } from '@dms/shared';
import {
  ArrowRight,
  Award,
  Calendar,
  Camera,
  Eye,
  FileText,
  KeyRound,
  Lock,
  MapPin,
  Newspaper,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { PublicShell } from '@/components/shared/public-shell';
import { SegmentedTabs, type SegmentedTabItem } from '@/components/shared/segmented-tabs';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { resolveApiMediaUrl } from '@/features/posts/api';
import {
  PortalApiError,
  usePublicAssessorDossierQuery,
  usePublicAssessorGateQuery,
  useUnlockAssessorMutation,
} from '../api';

type AssessorSectionTab = 'evidences' | 'activities';

function formatActivityDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

export function PublicAssessorUnitPage({ unitCode }: { unitCode: string }) {
  const gateQuery = usePublicAssessorGateQuery(unitCode);
  const unlockMutation = useUnlockAssessorMutation(unitCode);

  const [passcode, setPasscode] = useState('');
  const [passError, setPassError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AssessorSectionTab>('evidences');

  // Dossier filters
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [criterionId, setCriterionId] = useState<number | undefined>(undefined);
  const [academicYearId, setAcademicYearId] = useState<number | undefined>(undefined);
  const [sourceType, setSourceType] = useState<BorangSourceType | ''>('');

  // Activities (warta borang) filters
  const [activitySearch, setActivitySearch] = useState('');
  const [activityYearId, setActivityYearId] = useState<number | undefined>(undefined);

  const isUnlocked = Boolean(gateQuery.data?.unlocked);

  const dossierQuery = usePublicAssessorDossierQuery(
    unitCode,
    {
      page,
      q: search.trim() || undefined,
      criterionId,
      academicYearId,
      sourceType: sourceType || undefined,
    },
    isUnlocked,
  );

  const filteredBorangPosts = useMemo(() => {
    const list = dossierQuery.data?.borangPosts ?? [];
    const q = activitySearch.trim().toLowerCase();
    return list.filter((post) => {
      if (activityYearId && post.academicYearId !== activityYearId) {
        return false;
      }
      if (!q) return true;
      return (
        post.title.toLowerCase().includes(q) ||
        (post.excerpt?.toLowerCase().includes(q) ?? false) ||
        post.categoryName.toLowerCase().includes(q) ||
        (post.eventLocation?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [dossierQuery.data?.borangPosts, activitySearch, activityYearId]);

  const sectionTabs = useMemo<readonly SegmentedTabItem<AssessorSectionTab>[]>(
    () => [
      {
        id: 'evidences',
        label: 'Bukti Fisik Borang',
        icon: FileText,
        badge: dossierQuery.data?.meta.total ?? 0,
      },
      {
        id: 'activities',
        label: 'Kegiatan & Warta Borang',
        icon: Newspaper,
        badge: dossierQuery.data?.borangPosts.length ?? 0,
      },
    ],
    [dossierQuery.data?.meta.total, dossierQuery.data?.borangPosts.length],
  );

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    setPassError(null);
    try {
      await unlockMutation.mutateAsync(passcode);
      setPasscode('');
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Passcode tidak sesuai.');
    }
  };

  // Layar pemeriksaan gerbang / terkunci / login passcode asesor: tanpa header & footer publik
  if (gateQuery.isPending) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
        <p className="text-sm text-muted-foreground">Memeriksa status akses Portal Asesor...</p>
      </main>
    );
  }

  if (gateQuery.isError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
        <Card className="w-full max-w-lg border-destructive/40 bg-destructive/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-destructive">
              <ShieldAlert className="h-5 w-5" />
              <span>
                {gateQuery.error instanceof PortalApiError && gateQuery.error.status === 403
                  ? 'Akses Portal Asesor Terkunci (403)'
                  : 'Unit Tidak Ditemukan'}
              </span>
            </CardTitle>
            <CardDescription className="text-foreground">
              {gateQuery.error instanceof Error
                ? gateQuery.error.message
                : 'Portal Asesor untuk unit ini tidak dapat diakses saat ini.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Hubungi Unit Penjaminan Mutu (SPMI) atau Ketua Program Studi Universitas Bina Insan
            untuk aktivasi jendela tanggal asesmen lapangan.
          </CardContent>
        </Card>
      </main>
    );
  }

  if (!isUnlocked && gateQuery.data) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
        <Card className="w-full max-w-md shadow-lg">
          <CardHeader className="space-y-1.5">
            <CardTitle className="flex items-center gap-2 text-base">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Lock className="h-4 w-4" />
              </span>
              <span>Verifikasi Passcode Asesor</span>
            </CardTitle>
            <CardDescription>
              Dossier bukti borang <strong>{gateQuery.data.unit.name}</strong> dilindungi passcode
              selama masa asesmen.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleUnlock(e)} className="space-y-4">
              {passError ? (
                <div
                  role="alert"
                  className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {passError}
                </div>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="assessor-passcode">Masukkan Passcode Asesor *</Label>
                <Input
                  id="assessor-passcode"
                  type="password"
                  placeholder="••••••••"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <Button type="submit" className="w-full" disabled={unlockMutation.isPending}>
                <KeyRound className="h-4 w-4" />
                <span>{unlockMutation.isPending ? 'Memverifikasi...' : 'Buka Dossier Borang'}</span>
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <PublicShell>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div className="space-y-0.5">
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Portal Asesor Akreditasi — Unit {unitCode.toUpperCase()}
          </h1>
          <p className="text-xs text-muted-foreground">
            Bank Data Bukti Fisik Terverifikasi &amp; Dokumentasi Kegiatan Borang untuk keperluan
            asesmen lapangan.
          </p>
        </div>

        {dossierQuery.isPending ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            Memuat dossier bukti borang...
          </div>
        ) : dossierQuery.data ? (
          <div className="space-y-6">
            {/* Unit Header Banner */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <Award className="h-5 w-5 text-primary" />
                      <span>
                        {dossierQuery.data.unit.name}
                        {dossierQuery.data.unit.degreeLevel
                          ? ` (${dossierQuery.data.unit.degreeLevel})`
                          : ''}
                      </span>
                    </CardTitle>
                    <CardDescription className="mt-1">
                      Kode Unit: {dossierQuery.data.unit.code}
                      {dossierQuery.data.unit.accreditationInstrument
                        ? ` • Instrumen: ${dossierQuery.data.unit.accreditationInstrument}`
                        : ''}
                      {dossierQuery.data.unit.accreditationGrade
                        ? ` • Peringkat: ${dossierQuery.data.unit.accreditationGrade}`
                        : ''}
                    </CardDescription>
                  </div>
                  <StatusBadge
                    label={`Masa Akses: ${dossierQuery.data.unit.assessorAccessStart ?? '∞'} s.d. ${dossierQuery.data.unit.assessorAccessEnd ?? '∞'}`}
                    tone="success"
                  />
                </div>
              </CardHeader>
              {dossierQuery.data.unit.assessorNotes ? (
                <CardContent className="pt-0 text-xs text-muted-foreground">
                  <div className="rounded-md border border-border bg-muted/30 p-3 text-foreground">
                    {dossierQuery.data.unit.assessorNotes}
                  </div>
                </CardContent>
              ) : null}
            </Card>

            {/* Menu Tab Dossier Asesor */}
            <SegmentedTabs
              items={sectionTabs}
              value={activeTab}
              onChange={setActiveTab}
              ariaLabel="Menu Portal Asesor"
            />

            {activeTab === 'evidences' ? (
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Left Sidebar: Criteria Navigation */}
                <aside className="space-y-2 lg:col-span-4">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Filter Kriteria Akreditasi
                  </h2>
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCriterionId(undefined);
                        setPage(1);
                      }}
                      className={`flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                        criterionId === undefined
                          ? 'border-primary bg-primary/10 font-semibold text-primary'
                          : 'border-border bg-card hover:bg-accent'
                      }`}
                    >
                      <span>Semua Kriteria</span>
                      <span>{dossierQuery.data.meta.total}</span>
                    </button>
                    {dossierQuery.data.criteriaSummary.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setCriterionId(c.id);
                          setPage(1);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                          criterionId === c.id
                            ? 'border-primary bg-primary/10 font-semibold text-primary'
                            : 'border-border bg-card hover:bg-accent'
                        }`}
                      >
                        <span className="truncate">
                          <strong className="font-mono">{c.code}</strong> — {c.name}
                        </span>
                        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
                          {c.evidenceCount}
                        </span>
                      </button>
                    ))}
                  </div>
                </aside>

                {/* Right Content: Filter Bar + Evidence Cards */}
                <div className="space-y-4 lg:col-span-8">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[200px] flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        value={search}
                        onChange={(e) => {
                          setSearch(e.target.value);
                          setPage(1);
                        }}
                        placeholder="Cari judul bukti, nomor SK/surat, kategori..."
                        className="pl-8"
                      />
                    </div>
                    <Select
                      className="w-44"
                      value={academicYearId ? String(academicYearId) : ''}
                      onChange={(e) => {
                        setAcademicYearId(e.target.value ? Number(e.target.value) : undefined);
                        setPage(1);
                      }}
                    >
                      <option value="">Semua Tahun</option>
                      {dossierQuery.data.academicYears.map((y) => (
                        <option key={y.id} value={y.id}>
                          {y.name}
                        </option>
                      ))}
                    </Select>
                    <Select
                      className="w-40"
                      value={sourceType}
                      onChange={(e) => {
                        setSourceType(e.target.value as BorangSourceType | '');
                        setPage(1);
                      }}
                    >
                      <option value="">Semua Sumber</option>
                      <option value="document">Dokumen E-Arsip</option>
                      <option value="incoming_letter">Surat Masuk</option>
                      <option value="outgoing_letter">Surat Keluar</option>
                    </Select>
                  </div>

                  {dossierQuery.data.items.length === 0 ? (
                    <Card>
                      <CardContent className="py-12 text-center text-sm text-muted-foreground">
                        Tidak ditemukan bukti borang untuk kombinasi filter saat ini.
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="space-y-3">
                      {dossierQuery.data.items.map((ev) => (
                        <Card key={ev.uuid} className="transition-colors hover:border-primary/50">
                          <CardContent className="flex flex-wrap items-start justify-between gap-3 pt-4">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <StatusBadge label={ev.categoryLabel} tone="info" />
                                {ev.fileExtension ? (
                                  <StatusBadge
                                    label={ev.fileExtension.toUpperCase()}
                                    tone="neutral"
                                  />
                                ) : null}
                                {ev.isStamped ? (
                                  <StatusBadge label="QR Terverifikasi" tone="success" />
                                ) : null}
                              </div>
                              <Link
                                to="/bukti-borang/$uuid"
                                params={{ uuid: ev.uuid }}
                                className="block text-sm font-semibold text-foreground hover:text-primary hover:underline"
                              >
                                {ev.title}
                              </Link>
                              <div className="font-mono text-xs text-muted-foreground">
                                {ev.referenceNumber ?? 'Tanpa Nomor'}
                                {ev.issuedDate ? ` • ${ev.issuedDate}` : ''}
                                {ev.academicYearName ? ` • TA ${ev.academicYearName}` : ''}
                              </div>
                              {ev.criteria.length > 0 ? (
                                <div className="flex flex-wrap gap-1 pt-1">
                                  {ev.criteria.map((c) => (
                                    <span
                                      key={c.id}
                                      className="rounded border border-border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px]"
                                    >
                                      {c.code}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                            <div className="flex flex-col items-end gap-2">
                              <Link
                                to="/bukti-borang/$uuid"
                                params={{ uuid: ev.uuid }}
                                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>Pratinjau</span>
                              </Link>
                              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                <FileText className="h-3 w-3" />
                                {ev.viewsCount} lihat • {ev.downloadsCount} unduh
                              </span>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}

                  {dossierQuery.data.meta.totalPages > 1 ? (
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        Halaman {dossierQuery.data.meta.page} dari{' '}
                        {dossierQuery.data.meta.totalPages}
                      </span>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={page <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                          Sebelumnya
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={page >= dossierQuery.data.meta.totalPages}
                          onClick={() => setPage((p) => p + 1)}
                        >
                          Berikutnya
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
              /* Tab Kegiatan & Warta Borang Unit */
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[220px] flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={activitySearch}
                      onChange={(e) => setActivitySearch(e.target.value)}
                      placeholder="Cari judul kegiatan, lokasi, atau kategori warta..."
                      className="pl-8"
                    />
                  </div>
                  <Select
                    className="w-48"
                    value={activityYearId ? String(activityYearId) : ''}
                    onChange={(e) =>
                      setActivityYearId(e.target.value ? Number(e.target.value) : undefined)
                    }
                  >
                    <option value="">Semua Tahun Akademik</option>
                    {dossierQuery.data.academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name}
                      </option>
                    ))}
                  </Select>
                </div>

                {filteredBorangPosts.length === 0 ? (
                  <Card>
                    <CardContent className="py-12 text-center text-sm text-muted-foreground">
                      {dossierQuery.data.borangPosts.length === 0
                        ? 'Belum ada warta atau dokumentasi kegiatan yang ditandai sebagai bukti borang untuk unit ini.'
                        : 'Tidak ada kegiatan borang yang cocok dengan filter pencarian.'}
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredBorangPosts.map((post) => {
                      const thumb = resolveApiMediaUrl(post.thumbnailUrl);
                      const dateLabel = formatActivityDate(post.eventDate ?? post.publishedAt);
                      return (
                        <Card
                          key={post.id}
                          className="group flex flex-col overflow-hidden transition-all duration-300 ease-out hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/10 motion-reduce:transition-none motion-reduce:transform-none"
                        >
                          <Link
                            to="/berita/$slug"
                            params={{ slug: post.slug }}
                            className="block overflow-hidden"
                            tabIndex={-1}
                          >
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={post.title}
                                className="h-44 w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transition-none"
                                loading="lazy"
                              />
                            ) : (
                              <div className="flex h-44 w-full items-center justify-center bg-muted/40 text-muted-foreground transition-colors duration-300 group-hover:bg-primary/5 group-hover:text-primary">
                                <Newspaper className="h-6 w-6 transition-transform duration-300 group-hover:scale-110" />
                              </div>
                            )}
                          </Link>
                          <CardHeader className="flex-1 space-y-2 pb-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge label={post.categoryName} tone="info" />
                              {post.academicYearName ? (
                                <StatusBadge label={`TA ${post.academicYearName}`} tone="neutral" />
                              ) : null}
                              {post.photosCount > 0 ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                  <Camera className="h-3 w-3" />
                                  {post.photosCount} foto
                                </span>
                              ) : null}
                            </div>
                            <CardTitle className="line-clamp-2 text-base leading-snug">
                              <Link
                                to="/berita/$slug"
                                params={{ slug: post.slug }}
                                className="transition-colors duration-200 group-hover:text-primary hover:underline"
                              >
                                {post.title}
                              </Link>
                            </CardTitle>
                            {post.excerpt ? (
                              <CardDescription className="line-clamp-2 text-xs">
                                {post.excerpt}
                              </CardDescription>
                            ) : null}
                          </CardHeader>
                          <CardContent className="mt-auto space-y-3 border-t border-border/60 pt-3">
                            <div className="space-y-1 text-[11px] text-muted-foreground">
                              {dateLabel ? (
                                <div className="flex items-center gap-1.5">
                                  <Calendar className="h-3.5 w-3.5 shrink-0 text-primary/70" />
                                  <span>{dateLabel}</span>
                                </div>
                              ) : null}
                              {post.eventLocation ? (
                                <div className="flex items-center gap-1.5">
                                  <MapPin className="h-3.5 w-3.5 shrink-0 text-primary/70" />
                                  <span className="truncate">{post.eventLocation}</span>
                                </div>
                              ) : null}
                            </div>
                            <Link
                              to="/berita/$slug"
                              params={{ slug: post.slug }}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary transition-colors hover:underline"
                            >
                              <span>Lihat Detail Kegiatan</span>
                              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none" />
                            </Link>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}
      </main>
    </PublicShell>
  );
}
