import { useState } from 'react';
import { EXPORT_CENTER_PERMISSIONS, PERMISSIONS } from '@dms/shared';
import { Link } from '@tanstack/react-router';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileCheck2,
  FileClock,
  FileText,
  FileWarning,
  Mail,
  Newspaper,
  PenLine,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { ShineStatCard } from '@/components/shared/shine-stat-card';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { ShineBorder } from '@/components/ui/shine-border';
import { useCurrentUserQuery } from '@/features/auth/api';
import { useDashboardQuery } from '@/features/operations/api';
import { hasAnyClientPermission, hasClientPermission } from '@/lib/rbac';
import { AnnualPublishedChart } from './annual-published-chart';
import { UnitActivityDonutChart } from './unit-activity-donut-chart';

const MONTH_OPTIONS = [
  { value: '', label: 'Semua Bulan (Tahunan)' },
  { value: '1', label: 'Januari' },
  { value: '2', label: 'Februari' },
  { value: '3', label: 'Maret' },
  { value: '4', label: 'April' },
  { value: '5', label: 'Mei' },
  { value: '6', label: 'Juni' },
  { value: '7', label: 'Juli' },
  { value: '8', label: 'Agustus' },
  { value: '9', label: 'September' },
  { value: '10', label: 'Oktober' },
  { value: '11', label: 'November' },
  { value: '12', label: 'Desember' },
] as const;

const LIFECYCLE_LABELS: Record<string, string> = {
  draft: 'Draft',
  pending: 'Menunggu Approval',
  revision: 'Perlu Revisi',
  waiting_signature: 'Tunggu TTD Basah',
  approved: 'Disetujui / Aktif',
  rejected: 'Ditolak',
  expired: 'Kadaluarsa',
  archived: 'Diarsipkan',
};

export function OperationalDashboard() {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number | undefined>(undefined);

  const meQuery = useCurrentUserQuery();
  const dashQuery = useDashboardQuery(selectedYear, selectedMonth);

  const user = meQuery.data;
  const data = dashQuery.data;

  const canWelcomeBanner = hasClientPermission(user, 'view:dashboard_welcome_banner_widget');
  const canQuickActions = hasClientPermission(user, 'view:dashboard_quick_actions_widget');
  const canPendingLettersAlert = hasClientPermission(user, 'view:pending_letters_alert_widget');
  const canArchiveRadar = hasClientPermission(user, PERMISSIONS.WIDGET_ARCHIVE_COMPLETENESS);
  const canPendingApprovals = hasClientPermission(user, 'view:pending_approvals_widget');
  const canDocumentOverview = hasClientPermission(user, 'view:document_overview_widget');
  const canAnnualChart = hasClientPermission(user, 'view:annual_published_document_chart_widget');
  const canLifecycleStats = hasClientPermission(user, 'view:document_lifecycle_stats_widget');
  const canPostOverview = hasClientPermission(user, 'view:post_period_overview_widget');
  const canUnitActivity = hasClientPermission(user, PERMISSIONS.WIDGET_UNIT_ACTIVITY);
  const showAnalyticsSection =
    canDocumentOverview ||
    canAnnualChart ||
    canLifecycleStats ||
    canPostOverview ||
    canUnitActivity;

  const canViewDocuments = hasAnyClientPermission(user, ['view_any:document', 'view:document']);
  const canViewLetters = hasAnyClientPermission(user, [
    'view_any:incoming_letter',
    'view:incoming_letter',
    'view_any:outgoing_letter',
    'view:outgoing_letter',
    PERMISSIONS.LETTER_MANAGE_CENTRAL,
  ]);
  const canViewExports = hasAnyClientPermission(user, EXPORT_CENTER_PERMISSIONS);

  const yearOptions = [
    currentYear + 1,
    currentYear,
    currentYear - 1,
    currentYear - 2,
    currentYear - 3,
  ];

  return (
    <div className="min-w-0 space-y-6">
      {/* ======================== ZONA ATAS: REAL-TIME OPERATIONAL ======================== */}
      {canWelcomeBanner || canQuickActions ? (
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6">
          {canWelcomeBanner ? (
            <div className="min-w-0 flex-1 space-y-1">
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
                Selamat Datang, {user?.name ?? 'Pegawai UNIVBI'}
              </h1>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Unit: <span className="font-medium text-foreground">{user?.unit?.name ?? '-'}</span>{' '}
                ({user?.unit?.code ?? '-'}) • Role:{' '}
                <span className="font-medium text-foreground">{user?.roles.join(', ') || '-'}</span>
              </p>
            </div>
          ) : (
            <div className="flex-1" />
          )}

          {canQuickActions ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2 md:justify-end">
              {canViewDocuments ? (
                <Link to="/admin/documents">
                  <Button size="sm" variant="outline" className="relative gap-1.5">
                    <ShineBorder borderWidth={1.25} duration={7} className="-inset-px opacity-70" />
                    <FileText className="h-4 w-4" />
                    E-Arsip
                  </Button>
                </Link>
              ) : null}
              {canViewLetters ? (
                <Link to="/admin/letters">
                  <Button size="sm" variant="outline" className="relative gap-1.5">
                    <ShineBorder borderWidth={1.25} duration={7} className="-inset-px opacity-70" />
                    <Mail className="h-4 w-4" />
                    Persuratan
                  </Button>
                </Link>
              ) : null}
              {canViewExports ? (
                <Link to="/admin/exports">
                  <Button size="sm" variant="outline" className="relative gap-1.5">
                    <ShineBorder borderWidth={1.25} duration={7} className="-inset-px opacity-70" />
                    <Archive className="h-4 w-4" />
                    Ekspor Massal
                  </Button>
                </Link>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                className="gap-1.5"
                disabled={dashQuery.isFetching}
                onClick={() => void dashQuery.refetch()}
              >
                <RefreshCw className={`h-4 w-4 ${dashQuery.isFetching ? 'animate-spin' : ''}`} />
                Segarkan
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Personal Shortcuts */}
      {canQuickActions && data && data.zoneTop.shortcuts.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Pintasan Cepat:</span>
          {data.zoneTop.shortcuts.map((s) => (
            <a
              key={s.id}
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-accent"
            >
              <span>{s.title}</span>
              <ExternalLink className="h-3 w-3 text-muted-foreground" />
            </a>
          ))}
        </div>
      ) : null}

      {dashQuery.isPending ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Memuat data dashboard operasional...
        </div>
      ) : dashQuery.isError ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          Gagal memuat dashboard: {dashQuery.error.message}
        </div>
      ) : data ? (
        <>
          {/* 4 Kartu Antrean Real-Time */}
          {canPendingLettersAlert ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Link
                to="/admin/letters"
                search={{ tab: 'incoming', myTurn: true }}
                className="block"
              >
                <ShineStatCard className="h-full transition-transform hover:-translate-y-0.5">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardDescription>Giliran Baca Surat Masuk</CardDescription>
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/15 text-primary">
                      <Mail className="h-4 w-4" />
                    </span>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-primary">
                      {data.zoneTop.alerts.myTurnIncoming}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Menunggu tanda terima / disposisi Anda
                    </p>
                  </CardContent>
                </ShineStatCard>
              </Link>

              <Link to="/admin/documents" search={{ tab: 'pending_me' }} className="block">
                <ShineStatCard
                  className="h-full transition-transform hover:-translate-y-0.5"
                  primaryColor="#10b981"
                  secondaryColor="#0ea5e9"
                >
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardDescription>Antrean Approval Saya</CardDescription>
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--success-bg)] text-[var(--success)]">
                      <CheckCircle2 className="h-4 w-4" />
                    </span>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-[var(--success-fg)]">
                      {data.zoneTop.alerts.pendingMyApprovals}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Dokumen menunggu persetujuan role Anda
                    </p>
                  </CardContent>
                </ShineStatCard>
              </Link>

              <Link
                to="/admin/letters"
                search={{ tab: 'outgoing', status: 'pending_humas' }}
                className="block"
              >
                <ShineStatCard
                  className="h-full transition-transform hover:-translate-y-0.5"
                  primaryColor="#f59e0b"
                  secondaryColor="#f97316"
                >
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardDescription>Surat Keluar (Humas)</CardDescription>
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--warning-bg)] text-[var(--warning)]">
                      <PenLine className="h-4 w-4" />
                    </span>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-[var(--warning-fg)]">
                      {data.zoneTop.alerts.pendingHumasOutgoing}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Menunggu review & penomoran pusat
                    </p>
                  </CardContent>
                </ShineStatCard>
              </Link>

              <Link
                to="/admin/research-permits"
                search={{ status: 'pending_humas' }}
                className="block"
              >
                <ShineStatCard
                  className="h-full transition-transform hover:-translate-y-0.5"
                  primaryColor="#0ea5e9"
                  secondaryColor="#8b5cf6"
                >
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardDescription>Izin Penelitian Mahasiswa</CardDescription>
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--info-bg)] text-[var(--info)]">
                      <FileCheck2 className="h-4 w-4" />
                    </span>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-[var(--info-fg)]">
                      {data.zoneTop.alerts.pendingResearchPermits}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Pengajuan baru menunggu penerbitan
                    </p>
                  </CardContent>
                </ShineStatCard>
              </Link>
            </div>
          ) : null}

          {/* Radar Kelengkapan Arsip (Mutually Exclusive) + Antrean Approval Top 5 */}
          {(canArchiveRadar || canPendingApprovals) &&
            (() => {
              const totalRadarIssues =
                data.zoneTop.radar.incomingMissingPdf +
                data.zoneTop.radar.outgoingWaitingSignature +
                data.zoneTop.radar.documentsWaitingSignature +
                data.zoneTop.radar.documentsExpiringSoon30d +
                data.zoneTop.radar.documentsExpired;

              return (
                <div className="grid items-stretch gap-4 lg:grid-cols-12">
                  {canArchiveRadar ? (
                    <Card
                      className={`flex min-w-0 flex-col overflow-hidden ${canPendingApprovals ? 'lg:col-span-7' : 'lg:col-span-12'}`}
                    >
                      <CardHeader className="pb-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <CardTitle className="flex items-center gap-2">
                              <AlertTriangle className="h-4 w-4 text-warning" />
                              Radar Kelengkapan Arsip (Real-Time)
                            </CardTitle>
                            <CardDescription className="mt-0.5">
                              Lima indikator saling eksklusif untuk memantau berkas belum lengkap &
                              masa berlaku.
                            </CardDescription>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-[11px] font-semibold ${
                              totalRadarIssues === 0
                                ? 'bg-success-bg text-success-fg'
                                : 'bg-warning-bg text-warning-fg'
                            }`}
                          >
                            {totalRadarIssues === 0
                              ? 'Semua Lengkap'
                              : `${totalRadarIssues} Perlu Perhatian`}
                          </span>
                        </div>
                      </CardHeader>
                      <CardContent className="grid flex-1 gap-2.5 sm:grid-cols-2">
                        <Link
                          to="/admin/letters"
                          search={{ tab: 'incoming', missingFile: true }}
                          className="group flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/20 p-2.5 transition-all hover:border-warning-border hover:bg-accent/40"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-warning-bg text-warning">
                              <FileWarning className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0">
                              <div
                                className="truncate text-xs font-semibold leading-tight text-foreground"
                                title="Surat Masuk Tanpa PDF"
                              >
                                Surat Masuk Tanpa PDF
                              </div>
                              <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                                Belum ada unggahan scan
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <span className="min-w-[24px] rounded-md bg-warning-bg px-1.5 py-0.5 text-center text-[11px] font-bold tabular-nums text-warning-fg">
                              {data.zoneTop.radar.incomingMissingPdf}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5" />
                          </div>
                        </Link>

                        <Link
                          to="/admin/letters"
                          search={{ tab: 'outgoing', status: 'waiting_signature' }}
                          className="group flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/20 p-2.5 transition-all hover:border-info-border hover:bg-accent/40"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-info-bg text-info">
                              <PenLine className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0">
                              <div
                                className="truncate text-xs font-semibold leading-tight text-foreground"
                                title="Surat Keluar TTD Basah"
                              >
                                Surat Keluar TTD Basah
                              </div>
                              <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                                Menunggu unggah scan final
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <span className="min-w-[24px] rounded-md bg-info-bg px-1.5 py-0.5 text-center text-[11px] font-bold tabular-nums text-info-fg">
                              {data.zoneTop.radar.outgoingWaitingSignature}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5" />
                          </div>
                        </Link>

                        <Link
                          to="/admin/documents"
                          search={{ status: 'waiting_signature' }}
                          className="group flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/20 p-2.5 transition-all hover:border-violet-border hover:bg-accent/40"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-bg text-violet">
                              <FileClock className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0">
                              <div
                                className="truncate text-xs font-semibold leading-tight text-foreground"
                                title="Dokumen Tunggu Scan"
                              >
                                Dokumen Tunggu Scan
                              </div>
                              <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                                Menunggu tanda tangan basah
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <span className="min-w-[24px] rounded-md bg-violet-bg px-1.5 py-0.5 text-center text-[11px] font-bold tabular-nums text-violet-fg">
                              {data.zoneTop.radar.documentsWaitingSignature}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5" />
                          </div>
                        </Link>

                        <Link
                          to="/admin/documents"
                          search={{ status: 'approved' }}
                          className="group flex min-w-0 items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/20 p-2.5 transition-all hover:border-orange-border hover:bg-accent/40"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-bg text-orange">
                              <Clock className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0">
                              <div
                                className="truncate text-xs font-semibold leading-tight text-foreground"
                                title="Habis Masa Berlaku ≤ 30h"
                              >
                                Habis Masa Berlaku ≤ 30h
                              </div>
                              <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                                Segera jadwalkan pembaruan
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <span className="min-w-[24px] rounded-md bg-orange-bg px-1.5 py-0.5 text-center text-[11px] font-bold tabular-nums text-orange-fg">
                              {data.zoneTop.radar.documentsExpiringSoon30d}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5" />
                          </div>
                        </Link>

                        <Link
                          to="/admin/documents"
                          search={{ status: 'expired' }}
                          className={`group flex min-w-0 items-center justify-between gap-2 rounded-lg border p-2.5 transition-all sm:col-span-2 ${
                            data.zoneTop.radar.documentsExpired > 0
                              ? 'border-destructive/40 bg-destructive/8 hover:bg-destructive/15'
                              : 'border-border/80 bg-muted/20 hover:border-destructive/30 hover:bg-accent/40'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                data.zoneTop.radar.documentsExpired > 0
                                  ? 'bg-destructive/20 text-destructive'
                                  : 'bg-destructive/10 text-destructive/80'
                              }`}
                            >
                              <ShieldAlert className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0">
                              <div
                                className={`truncate text-xs font-semibold leading-tight ${
                                  data.zoneTop.radar.documentsExpired > 0
                                    ? 'text-destructive'
                                    : 'text-foreground'
                                }`}
                              >
                                Dokumen Kadaluarsa
                              </div>
                              <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                                Arsip melewati tanggal berlaku — perlu pembaruan atau pengarsipan
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <span className="min-w-[24px] rounded-md bg-destructive/15 px-1.5 py-0.5 text-center text-[11px] font-bold tabular-nums text-destructive">
                              {data.zoneTop.radar.documentsExpired}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5" />
                          </div>
                        </Link>
                      </CardContent>
                    </Card>
                  ) : null}

                  {canPendingApprovals ? (
                    <Card
                      className={`flex min-w-0 flex-col overflow-hidden ${canArchiveRadar ? 'lg:col-span-5' : 'lg:col-span-12'}`}
                    >
                      <CardHeader className="pb-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <CardTitle className="flex items-center gap-2">
                              <ClipboardCheck className="h-4 w-4 text-primary" />
                              Top 5 Persetujuan Menunggu
                            </CardTitle>
                            <CardDescription className="mt-0.5">
                              Dokumen terbaru yang memerlukan tindakan role Anda.
                            </CardDescription>
                          </div>
                          <Link
                            to="/admin/documents"
                            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
                          >
                            <span>Lihat Semua</span>
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        </div>
                      </CardHeader>
                      <CardContent className="flex flex-1 flex-col">
                        {data.zoneTop.pendingApprovals.length === 0 ? (
                          <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-border/80 bg-muted/20 px-4 py-8 text-center">
                            <span className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-lg bg-success-bg text-success">
                              <CheckCircle2 className="h-5 w-5" />
                            </span>
                            <div className="text-sm font-semibold text-foreground">
                              Semua Persetujuan Selesai
                            </div>
                            <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                              Tidak ada antrean dokumen yang menunggu persetujuan role Anda saat
                              ini.
                            </p>
                          </div>
                        ) : (
                          <ul className="divide-y divide-border/70">
                            {data.zoneTop.pendingApprovals.map((item) => (
                              <li
                                key={`${item.documentId}-${item.stepOrder}`}
                                className="flex items-center justify-between gap-2.5 py-2 first:pt-0 last:pb-0"
                              >
                                <div className="min-w-0 flex-1">
                                  <Link
                                    to="/admin/documents/$id"
                                    params={{ id: String(item.documentId) }}
                                    title={item.title}
                                    className="block truncate text-xs font-medium leading-snug text-foreground hover:text-primary"
                                  >
                                    {item.title}
                                  </Link>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                                    <span className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] font-medium text-foreground">
                                      {item.unitCode}
                                    </span>
                                    <span>
                                      Tahap {item.stepOrder} • {item.approverRole}
                                    </span>
                                  </div>
                                </div>
                                <Link
                                  to="/admin/documents/$id"
                                  params={{ id: String(item.documentId) }}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
                                >
                                  Tinjau
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </CardContent>
                    </Card>
                  ) : null}
                </div>
              );
            })()}

          {/* ======================== ZONA ANALITIK: VERSIONED STATS CACHE ======================== */}
          {showAnalyticsSection ? (
            <div className="space-y-4 border-t border-border pt-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-semibold">
                    <BarChart3 className="h-5 w-5 text-primary" />
                    Zona Analitik & Statistik Periode
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Didukung Versioned Stats Cache ({data.cacheDriver.toUpperCase()} •{' '}
                    {data.zoneAnalytics.cached ? 'HIT cache' : 'FRESH query'})
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                  <Select
                    aria-label="Filter Tahun Analitik"
                    value={String(selectedYear)}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="w-full min-w-0 sm:w-36"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        Tahun {y}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label="Filter Bulan Analitik"
                    value={selectedMonth ? String(selectedMonth) : ''}
                    onChange={(e) =>
                      setSelectedMonth(e.target.value ? Number(e.target.value) : undefined)
                    }
                    className="w-full min-w-0 sm:w-48"
                  >
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m.label} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {/* KPI Analitik Dokumen */}
              {canDocumentOverview ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <ShineStatCard primaryColor="#2563eb" secondaryColor="#0ea5e9">
                    <CardHeader className="pb-1">
                      <CardDescription>Total Dokumen</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold text-primary">
                        {data.zoneAnalytics.documentOverview.total}
                      </div>
                    </CardContent>
                  </ShineStatCard>
                  <ShineStatCard primaryColor="#10b981" secondaryColor="#0ea5e9">
                    <CardHeader className="pb-1">
                      <CardDescription>Disetujui</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold text-[var(--success-fg)]">
                        {data.zoneAnalytics.documentOverview.approved}
                      </div>
                    </CardContent>
                  </ShineStatCard>
                  <ShineStatCard primaryColor="#f59e0b" secondaryColor="#fbbf24">
                    <CardHeader className="pb-1">
                      <CardDescription>Pending</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold text-[var(--warning-fg)]">
                        {data.zoneAnalytics.documentOverview.pending}
                      </div>
                    </CardContent>
                  </ShineStatCard>
                  <ShineStatCard primaryColor="#f97316" secondaryColor="#f59e0b">
                    <CardHeader className="pb-1">
                      <CardDescription>Revisi</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold text-[var(--orange-fg)]">
                        {data.zoneAnalytics.documentOverview.revision}
                      </div>
                    </CardContent>
                  </ShineStatCard>
                  <ShineStatCard primaryColor="#ef4444" secondaryColor="#f97316">
                    <CardHeader className="pb-1">
                      <CardDescription>Rahasia (Confidential)</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold text-[var(--destructive-fg)]">
                        {data.zoneAnalytics.documentOverview.confidential}
                      </div>
                    </CardContent>
                  </ShineStatCard>
                </div>
              ) : null}

              {/* Grafik Tahunan + Siklus Hidup + Berita */}
              {canAnnualChart || canLifecycleStats || canPostOverview ? (
                <div className="grid items-stretch gap-4 lg:grid-cols-12">
                  {canAnnualChart ? (
                    <AnnualPublishedChart
                      year={data.zoneAnalytics.year}
                      data={data.zoneAnalytics.annualPublishedChart}
                      selectedMonth={selectedMonth}
                      onSelectMonth={setSelectedMonth}
                      className={
                        canLifecycleStats || canPostOverview ? 'lg:col-span-7' : 'lg:col-span-12'
                      }
                    />
                  ) : null}

                  {canLifecycleStats || canPostOverview ? (
                    <div
                      className={`min-w-0 space-y-4 ${canAnnualChart ? 'lg:col-span-5' : 'lg:col-span-12'}`}
                    >
                      {canLifecycleStats ? (
                        <Card className="min-w-0 overflow-hidden">
                          <CardHeader className="pb-3">
                            <CardTitle className="flex items-center gap-2">
                              <Sparkles className="h-4 w-4 shrink-0 text-primary" />
                              Distribusi Siklus Hidup Dokumen
                            </CardTitle>
                          </CardHeader>
                          <CardContent className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                            {Object.entries(LIFECYCLE_LABELS).map(([key, label]) => (
                              <div
                                key={key}
                                className="flex min-w-0 items-center justify-between gap-2 rounded border border-border px-2.5 py-1.5"
                              >
                                <span className="truncate text-muted-foreground">{label}</span>
                                <span className="shrink-0 font-semibold tabular-nums">
                                  {data.zoneAnalytics.lifecycleStats[key] ?? 0}
                                </span>
                              </div>
                            ))}
                          </CardContent>
                        </Card>
                      ) : null}

                      {canPostOverview ? (
                        <Card className="min-w-0 overflow-hidden">
                          <CardHeader className="pb-3">
                            <CardTitle className="flex items-center gap-2">
                              <Newspaper className="h-4 w-4 text-primary" />
                              Statistik Publikasi Berita
                            </CardTitle>
                          </CardHeader>
                          <CardContent className="grid grid-cols-2 gap-2 text-xs">
                            <div className="rounded border border-border p-2.5">
                              <div className="text-muted-foreground">Harian</div>
                              <div className="text-lg font-bold">
                                {data.zoneAnalytics.postPeriodOverview.daily}
                              </div>
                            </div>
                            <div className="rounded border border-border p-2.5">
                              <div className="text-muted-foreground">Mingguan</div>
                              <div className="text-lg font-bold">
                                {data.zoneAnalytics.postPeriodOverview.weekly}
                              </div>
                            </div>
                            <div className="rounded border border-border p-2.5">
                              <div className="text-muted-foreground">Bulanan</div>
                              <div className="text-lg font-bold">
                                {data.zoneAnalytics.postPeriodOverview.monthly}
                              </div>
                            </div>
                            <Link
                              to="/admin/posts"
                              search={{ status: 'pending_review' }}
                              className="rounded border border-warning-border bg-warning-bg/60 p-2.5 transition-colors hover:bg-warning-bg"
                            >
                              <div className="text-warning-fg">Menunggu Moderasi</div>
                              <div className="text-lg font-bold text-warning-fg">
                                {data.zoneAnalytics.postPeriodOverview.pendingReview}
                              </div>
                            </Link>
                          </CardContent>
                        </Card>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Grafik Donut Monitoring Keaktifan Unit (Dokumen + Surat Masuk/Keluar) */}
              {canUnitActivity && data.zoneAnalytics.unitActivityChart ? (
                <UnitActivityDonutChart
                  year={data.zoneAnalytics.year}
                  month={data.zoneAnalytics.month}
                  data={data.zoneAnalytics.unitActivityChart}
                />
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
