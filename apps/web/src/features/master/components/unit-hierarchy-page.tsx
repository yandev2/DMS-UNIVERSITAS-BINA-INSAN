import { createRef, useMemo, useRef, useState, type RefObject } from 'react';
import { Link } from '@tanstack/react-router';
import { UNIT_TYPES } from '@dms/shared';
import {
  ArrowLeft,
  Building2,
  ChevronRight,
  GitBranch,
  GraduationCap,
  Layers,
  Network,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
import { AnimatedBeam } from '@/components/ui/animated-beam';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { useUnitsQuery } from '../api';

interface UnitNode {
  id: number;
  code: string;
  name: string;
  type: string;
  degreeLevel: string | null;
  parentId: number | null;
  materializedPath: string;
  primaryDomain: string | null;
  accreditationInstrument: string | null;
  accreditationGrade: string | null;
  description: string | null;
  isActive: boolean;
}

type ViewMode = 'org' | 'focus';

function getBeamColorForUnit(type: string): string {
  switch (type) {
    case 'rektorat':
    case 'pimpinan':
      return '#639cf5';
    case 'fakultas':
    case 'prodi':
      return '#34b88a';
    case 'lembaga':
      return '#8b8cf8';
    default:
      return '#d99b43';
  }
}

function getUnitIcon(type: string) {
  if (type === 'fakultas' || type === 'prodi') return GraduationCap;
  if (type === 'lembaga') return Shield;
  if (type === 'rektorat' || type === 'pimpinan') return Network;
  return Building2;
}

export function UnitHierarchyPage() {
  const unitsQuery = useUnitsQuery();
  const units: UnitNode[] = useMemo(() => unitsQuery.data ?? [], [unitsQuery.data]);

  const [viewMode, setViewMode] = useState<ViewMode>('org');
  const [focusUnitId, setFocusUnitId] = useState<number | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [animated, setAnimated] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(100);

  const unitById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const childrenByParent = useMemo(() => {
    const map = new Map<number | null, UnitNode[]>();
    for (const u of units) {
      const key = u.parentId ?? null;
      const list = map.get(key) ?? [];
      list.push(u);
      map.set(key, list);
    }
    return map;
  }, [units]);

  const rootUnit = useMemo(
    () => units.find((u) => u.parentId === null) ?? units[0] ?? null,
    [units],
  );

  const activeFocusUnit = useMemo(() => {
    if (focusUnitId !== null && unitById.has(focusUnitId)) {
      return unitById.get(focusUnitId) ?? null;
    }
    return rootUnit;
  }, [focusUnitId, unitById, rootUnit]);

  const selectedUnit = useMemo(() => {
    if (selectedUnitId !== null && unitById.has(selectedUnitId)) {
      return unitById.get(selectedUnitId) ?? null;
    }
    return activeFocusUnit;
  }, [selectedUnitId, unitById, activeFocusUnit]);

  // Breadcrumb path dari root hingga activeFocusUnit
  const breadcrumbs = useMemo(() => {
    const trail: UnitNode[] = [];
    let cursor = activeFocusUnit;
    const guard = new Set<number>();
    while (cursor && !guard.has(cursor.id)) {
      guard.add(cursor.id);
      trail.unshift(cursor);
      cursor = cursor.parentId !== null ? (unitById.get(cursor.parentId) ?? null) : null;
    }
    return trail;
  }, [activeFocusUnit, unitById]);

  // Daftar unit yang memiliki sub-unit (untuk dropdown lompat cepat di mode Fokus)
  const parentCandidates = useMemo(
    () => units.filter((u) => (childrenByParent.get(u.id)?.length ?? 0) > 0),
    [units, childrenByParent],
  );

  // Anak langsung pada Mode Fokus
  const directChildren = useMemo(() => {
    if (!activeFocusUnit) return [];
    const list = childrenByParent.get(activeFocusUnit.id) ?? [];
    if (!typeFilter) return list;
    return list.filter((u) => u.type === typeFilter);
  }, [activeFocusUnit, childrenByParent, typeFilter]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Struktur Organisasi Universitas Bina Insan"
        description="Bagan hirarki resmi UNIVBI berbasis Garis Komando dan Garis Koordinasi dari data struktur unit aktif."
        actions={
          <Link to="/admin/units">
            <Button variant="outline" size="sm" className="gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Kembali ke Tabel Unit
            </Button>
          </Link>
        }
      />

      {/* Toolbar Kontrol */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card/80 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5">
            <Button
              type="button"
              size="sm"
              variant={viewMode === 'org' ? 'default' : 'ghost'}
              className="h-7 gap-1.5 px-2.5 text-xs"
              onClick={() => setViewMode('org')}
            >
              <Layers className="h-3.5 w-3.5" />
              Bagan Organisasi
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewMode === 'focus' ? 'default' : 'ghost'}
              className="h-7 gap-1.5 px-2.5 text-xs"
              onClick={() => setViewMode('focus')}
            >
              <GitBranch className="h-3.5 w-3.5" />
              Fokus Cabang
            </Button>
          </div>

          {viewMode === 'org' ? (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="h-8 w-8"
                aria-label="Perkecil zoom"
                disabled={zoom <= 65}
                onClick={() => setZoom((z) => Math.max(65, z - 10))}
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>
              <span className="min-w-[44px] text-center text-xs font-medium tabular-nums text-muted-foreground">
                {zoom}%
              </span>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="h-8 w-8"
                aria-label="Perbesar zoom"
                disabled={zoom >= 115}
                onClick={() => setZoom((z) => Math.min(115, z + 10))}
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>
              {zoom !== 100 ? (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  aria-label="Reset zoom"
                  onClick={() => setZoom(100)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              <Select
                aria-label="Pilih unit induk fokus"
                className="w-60 text-xs"
                value={activeFocusUnit ? String(activeFocusUnit.id) : ''}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  if (id > 0) {
                    setFocusUnitId(id);
                    setSelectedUnitId(id);
                  }
                }}
              >
                {parentCandidates.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    [{u.code}] {u.name}
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Filter tipe sub-unit"
                className="w-40 text-xs"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="">Semua Tipe Anak</option>
                {UNIT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </>
          )}
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 text-xs"
          onClick={() => setAnimated((a) => !a)}
        >
          {animated ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {animated ? 'Animasi Aktif' : 'Animasi Dijeda'}
        </Button>
      </div>

      {/* Breadcrumb Drill-Down (Mode Fokus Cabang) */}
      {viewMode === 'focus' && breadcrumbs.length > 0 ? (
        <nav
          aria-label="Breadcrumb hirarki unit"
          className="flex flex-wrap items-center gap-1 text-xs"
        >
          {breadcrumbs.map((node, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <div key={node.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setFocusUnitId(node.id);
                    setSelectedUnitId(node.id);
                  }}
                  className={cn(
                    'rounded-md px-2 py-1 font-medium transition-colors',
                    isLast
                      ? 'bg-primary/15 text-primary'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  [{node.code}] {node.name}
                </button>
                {!isLast ? <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" /> : null}
              </div>
            );
          })}
        </nav>
      ) : null}

      {/* Kanvas Visualisasi */}
      {unitsQuery.isPending ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Memuat struktur organisasi unit...
          </CardContent>
        </Card>
      ) : !rootUnit ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Belum ada data unit yang tersedia.
          </CardContent>
        </Card>
      ) : viewMode === 'org' ? (
        <OfficialOrgChartCanvas
          rootUnit={rootUnit}
          childrenByParent={childrenByParent}
          selectedUnitId={selectedUnit?.id ?? null}
          animated={animated}
          zoom={zoom}
          onSelectUnit={(u) => setSelectedUnitId(u.id)}
          onDrillDown={(u) => {
            setFocusUnitId(u.id);
            setSelectedUnitId(u.id);
            setTypeFilter('');
            setViewMode('focus');
          }}
        />
      ) : activeFocusUnit ? (
        <FocusBranchCanvas
          parentUnit={activeFocusUnit}
          childUnits={directChildren}
          childrenByParent={childrenByParent}
          selectedUnitId={selectedUnit?.id ?? null}
          animated={animated}
          onSelectUnit={(u) => setSelectedUnitId(u.id)}
          onDrillDown={(u) => {
            setFocusUnitId(u.id);
            setSelectedUnitId(u.id);
            setTypeFilter('');
          }}
        />
      ) : null}

      {/* Panel Detail Unit Terpilih */}
      {selectedUnit ? (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />[{selectedUnit.code}]{' '}
                  {selectedUnit.name}
                </CardTitle>
                <CardDescription className="mt-0.5 font-mono">
                  Garis Komando: {selectedUnit.materializedPath}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge label={selectedUnit.type} tone="info" />
                {selectedUnit.degreeLevel ? (
                  <StatusBadge label={selectedUnit.degreeLevel} tone="neutral" />
                ) : null}
                <StatusBadge
                  label={selectedUnit.isActive ? 'Aktif' : 'Nonaktif'}
                  tone={selectedUnit.isActive ? 'success' : 'danger'}
                />
                {(childrenByParent.get(selectedUnit.id)?.length ?? 0) > 0 &&
                (viewMode !== 'focus' || selectedUnit.id !== activeFocusUnit?.id) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 px-2.5 text-xs"
                    onClick={() => {
                      setViewMode('focus');
                      setFocusUnitId(selectedUnit.id);
                      setTypeFilter('');
                    }}
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    Fokus Cabang Ini ({childrenByParent.get(selectedUnit.id)?.length ?? 0})
                  </Button>
                ) : null}
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-md border border-border/80 bg-muted/20 p-2.5">
              <div className="text-muted-foreground">Domain Utama</div>
              <div className="mt-0.5 font-semibold text-foreground">
                {selectedUnit.primaryDomain ?? 'general'}
              </div>
            </div>
            <div className="rounded-md border border-border/80 bg-muted/20 p-2.5">
              <div className="text-muted-foreground">Instrumen Akreditasi</div>
              <div className="mt-0.5 font-semibold text-foreground">
                {selectedUnit.accreditationInstrument ?? '—'}
                {selectedUnit.accreditationGrade ? ` (${selectedUnit.accreditationGrade})` : ''}
              </div>
            </div>
            <div className="rounded-md border border-border/80 bg-muted/20 p-2.5">
              <div className="text-muted-foreground">Sub-Unit Langsung</div>
              <div className="mt-0.5 font-semibold text-foreground">
                {childrenByParent.get(selectedUnit.id)?.length ?? 0} unit
              </div>
            </div>
            <div className="rounded-md border border-border/80 bg-muted/20 p-2.5">
              <div className="text-muted-foreground">Keterangan</div>
              <div className="mt-0.5 truncate font-medium text-foreground">
                {selectedUnit.description ?? 'Unit struktural resmi UNIVBI'}
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

// ======================== KARTU NODE BAGAN ORGANISASI ========================

interface OrgNodeCardProps {
  unit: UnitNode;
  selected: boolean;
  subCount?: number;
  variant?: 'root' | 'default' | 'compact';
  onSelect: (unit: UnitNode) => void;
  onDrillDown?: (unit: UnitNode) => void;
  nodeRef?: RefObject<HTMLButtonElement | null>;
  className?: string;
}

function OrgNodeCard({
  unit,
  selected,
  subCount = 0,
  variant = 'default',
  onSelect,
  onDrillDown,
  nodeRef,
  className,
}: OrgNodeCardProps) {
  const Icon = getUnitIcon(unit.type);
  const accentColor = getBeamColorForUnit(unit.type);

  if (variant === 'root') {
    return (
      <button
        ref={nodeRef}
        type="button"
        onClick={() => onSelect(unit)}
        className={cn(
          'relative z-[2] flex w-full max-w-[300px] items-center gap-3 rounded-lg border-2 bg-card px-4 py-3 text-left shadow-sm transition-all hover:border-primary',
          selected ? 'border-primary ring-2 ring-primary/25' : 'border-primary/60',
          className,
        )}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-bold text-primary">{unit.code}</span>
            <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-primary">
              {unit.type}
            </span>
          </div>
          <div className="mt-0.5 text-sm font-semibold leading-snug text-foreground">
            {unit.name}
          </div>
        </div>
      </button>
    );
  }

  if (variant === 'compact') {
    return (
      <button
        ref={nodeRef}
        type="button"
        onClick={() => onSelect(unit)}
        className={cn(
          'relative z-[2] flex w-full items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-2 text-left transition-all hover:border-primary/60',
          selected ? 'border-primary ring-2 ring-primary/20' : 'border-border',
          className,
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[10px] font-bold" style={{ color: accentColor }}>
              {unit.code}
            </span>
            {unit.degreeLevel ? (
              <span className="rounded bg-muted px-1 py-0.2 text-[9px] font-semibold text-muted-foreground">
                {unit.degreeLevel}
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 truncate text-xs font-medium text-foreground" title={unit.name}>
            {unit.name}
          </div>
        </div>
      </button>
    );
  }

  return (
    <button
      ref={nodeRef}
      type="button"
      onClick={() => onSelect(unit)}
      onDoubleClick={() => {
        if (subCount > 0 && onDrillDown) onDrillDown(unit);
      }}
      className={cn(
        'relative z-[2] flex w-full flex-col justify-between gap-1.5 rounded-lg border bg-card p-3 text-left shadow-2xs transition-all hover:border-primary/60',
        selected ? 'border-primary ring-2 ring-primary/20' : 'border-border',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
          style={{ backgroundColor: `${accentColor}22`, color: accentColor }}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
          {unit.code}
        </span>
      </div>
      <div className="min-w-0">
        <div className="line-clamp-2 text-xs font-semibold leading-snug text-foreground">
          {unit.name}
        </div>
        <div className="mt-1 flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
          <span className="uppercase">{unit.type.replace('_', ' ')}</span>
          {subCount > 0 && onDrillDown ? (
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                onDrillDown(unit);
              }}
              className="inline-flex items-center gap-0.5 rounded bg-primary/15 px-1.5 py-0.5 font-semibold text-primary hover:bg-primary/25"
            >
              {subCount} sub
              <ChevronRight className="h-3 w-3" />
            </span>
          ) : null}
        </div>
      </div>
    </button>
  );
}

// ======================== MODE 1: BAGAN ORGANISASI RESMI UNIVBI ========================

interface OfficialOrgChartCanvasProps {
  rootUnit: UnitNode;
  childrenByParent: Map<number | null, UnitNode[]>;
  selectedUnitId: number | null;
  animated: boolean;
  zoom: number;
  onSelectUnit: (unit: UnitNode) => void;
  onDrillDown: (unit: UnitNode) => void;
}

function OfficialOrgChartCanvas({
  rootUnit,
  childrenByParent,
  selectedUnitId,
  animated,
  zoom,
  onSelectUnit,
  onDrillDown,
}: OfficialOrgChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Kelompokkan anak langsung REKTORAT sesuai jenjang Bagan Struktur Organisasi Resmi UNIVBI
  const tiers = useMemo(() => {
    const direct = childrenByParent.get(rootUnit.id) ?? [];

    const spmi =
      direct.find((u) => u.code === 'SPMI' || u.primaryDomain === 'quality_assurance') ?? null;
    const senat =
      direct.find((u) => u.code === 'SENAT' || u.primaryDomain === 'senate_policy') ?? null;

    const topIds = new Set<number>();
    if (spmi) topIds.add(spmi.id);
    if (senat) topIds.add(senat.id);

    const sekretariatBiro = direct.filter((u) => !topIds.has(u.id) && u.type === 'biro');
    const wareks = direct
      .filter((u) => !topIds.has(u.id) && u.type === 'pimpinan')
      .sort((a, b) => a.code.localeCompare(b.code));
    const faculties = direct
      .filter((u) => !topIds.has(u.id) && u.type === 'fakultas')
      .sort((a, b) => a.code.localeCompare(b.code));
    const upts = direct
      .filter((u) => !topIds.has(u.id) && u.type === 'upt')
      .sort((a, b) => a.code.localeCompare(b.code));

    const assigned = new Set<number>([
      ...topIds,
      ...sekretariatBiro.map((u) => u.id),
      ...wareks.map((u) => u.id),
      ...faculties.map((u) => u.id),
      ...upts.map((u) => u.id),
    ]);
    const others = direct.filter((u) => !assigned.has(u.id));

    return { spmi, senat, sekretariatBiro, wareks, faculties, upts, others };
  }, [rootUnit.id, childrenByParent]);

  // Ref untuk setiap node + titik hub tengah batang utama agar garis rapi tidak melintasi kartu
  const facultyHubRef = useRef<HTMLDivElement>(null);
  const uptHubRef = useRef<HTMLDivElement>(null);
  const otherHubRef = useRef<HTMLDivElement>(null);

  const refMap = useMemo(() => {
    const map = new Map<number, RefObject<HTMLButtonElement | null>>();
    const register = (u: UnitNode | null) => {
      if (u && !map.has(u.id)) map.set(u.id, createRef<HTMLButtonElement>());
    };
    register(rootUnit);
    register(tiers.spmi);
    register(tiers.senat);
    for (const u of tiers.sekretariatBiro) register(u);
    for (const w of tiers.wareks) {
      register(w);
      for (const child of childrenByParent.get(w.id) ?? []) register(child);
    }
    for (const f of tiers.faculties) {
      register(f);
      for (const child of childrenByParent.get(f.id) ?? []) register(child);
    }
    for (const u of tiers.upts) register(u);
    for (const u of tiers.others) register(u);
    return map;
  }, [rootUnit, tiers, childrenByParent]);

  const scale = zoom / 100;

  return (
    <Card className="isolate overflow-hidden">
      <CardContent className="p-0">
        <div className="dms-scroll-smooth overflow-x-auto bg-muted/10 p-5 sm:p-8">
          <div
            className="mx-auto"
            style={{
              width: `${Math.round(1200 * scale)}px`,
            }}
          >
            <div
              style={{
                width: '1200px',
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }}
            >
              <div
                ref={containerRef}
                className="relative flex flex-col items-center gap-12 pb-6 pt-2"
              >
                {/* ==================== TIER 1: REKTOR + SPMI (KIRI) + SENAT & SEKRETARIAT (KANAN) ==================== */}
                <section aria-label="Pimpinan Tertinggi & Lembaga Koordinasi" className="w-full">
                  <div className="grid grid-cols-[260px_1fr_260px] items-start gap-6">
                    {/* Kiri: SPMI (Garis Koordinasi) */}
                    <div className="flex flex-col items-end pt-1">
                      {tiers.spmi ? (
                        <OrgNodeCard
                          unit={tiers.spmi}
                          selected={selectedUnitId === tiers.spmi.id}
                          nodeRef={refMap.get(tiers.spmi.id)}
                          onSelect={onSelectUnit}
                        />
                      ) : null}
                    </div>

                    {/* Tengah: REKTORAT */}
                    <div className="flex justify-center">
                      <OrgNodeCard
                        unit={rootUnit}
                        variant="root"
                        selected={selectedUnitId === rootUnit.id}
                        nodeRef={refMap.get(rootUnit.id)}
                        onSelect={onSelectUnit}
                      />
                    </div>

                    {/* Kanan: SENAT (Garis Koordinasi) + Sekretariat/Humas (Garis Komando) */}
                    <div className="flex flex-col gap-2.5 pt-1">
                      {tiers.senat ? (
                        <OrgNodeCard
                          unit={tiers.senat}
                          selected={selectedUnitId === tiers.senat.id}
                          nodeRef={refMap.get(tiers.senat.id)}
                          onSelect={onSelectUnit}
                        />
                      ) : null}
                      {tiers.sekretariatBiro.map((biro) => (
                        <OrgNodeCard
                          key={biro.id}
                          unit={biro}
                          variant="compact"
                          selected={selectedUnitId === biro.id}
                          nodeRef={refMap.get(biro.id)}
                          onSelect={onSelectUnit}
                        />
                      ))}
                    </div>
                  </div>
                </section>

                {/* ==================== TIER 2: WAKIL REKTOR I & II + BIRO DI BAWAHNYA ==================== */}
                {tiers.wareks.length > 0 ? (
                  <section aria-label="Wakil Rektor dan Biro" className="w-full pt-2">
                    <div className="grid grid-cols-2 gap-12 px-4">
                      {tiers.wareks.map((warek) => {
                        const biros = childrenByParent.get(warek.id) ?? [];
                        return (
                          <div key={warek.id} className="flex flex-col items-center gap-10">
                            <div className="w-full max-w-[320px]">
                              <OrgNodeCard
                                unit={warek}
                                selected={selectedUnitId === warek.id}
                                subCount={biros.length}
                                nodeRef={refMap.get(warek.id)}
                                onSelect={onSelectUnit}
                                onDrillDown={onDrillDown}
                              />
                            </div>

                            {biros.length > 0 ? (
                              <div
                                className={cn(
                                  'grid w-full gap-3',
                                  biros.length === 1 ? 'max-w-[260px] grid-cols-1' : 'grid-cols-2',
                                )}
                              >
                                {biros.map((biro) => (
                                  <OrgNodeCard
                                    key={biro.id}
                                    unit={biro}
                                    selected={selectedUnitId === biro.id}
                                    subCount={childrenByParent.get(biro.id)?.length ?? 0}
                                    nodeRef={refMap.get(biro.id)}
                                    onSelect={onSelectUnit}
                                    onDrillDown={onDrillDown}
                                  />
                                ))}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {/* ==================== TIER 3: FAKULTAS & PROGRAM STUDI ==================== */}
                {tiers.faculties.length > 0 ? (
                  <section aria-label="Fakultas dan Program Studi" className="relative w-full pt-4">
                    {/* Titik hub batang utama menuju Fakultas */}
                    <div className="mb-8 flex flex-col items-center">
                      <div
                        ref={facultyHubRef}
                        className="relative z-[2] rounded-md border border-success-border bg-card px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-success-fg shadow-2xs"
                      >
                        Fakultas & Program Studi
                      </div>
                    </div>

                    <div
                      className={cn(
                        'grid gap-6',
                        tiers.faculties.length === 1
                          ? 'mx-auto max-w-md grid-cols-1'
                          : tiers.faculties.length === 2
                            ? 'grid-cols-2'
                            : 'grid-cols-3',
                      )}
                    >
                      {tiers.faculties.map((fakultas) => {
                        const prodis = childrenByParent.get(fakultas.id) ?? [];
                        return (
                          <div key={fakultas.id} className="flex flex-col">
                            <OrgNodeCard
                              unit={fakultas}
                              selected={selectedUnitId === fakultas.id}
                              subCount={prodis.length}
                              nodeRef={refMap.get(fakultas.id)}
                              onSelect={onSelectUnit}
                              onDrillDown={onDrillDown}
                            />

                            {/* Daftar Program Studi di bawah Fakultas induknya */}
                            {prodis.length > 0 ? (
                              <div className="relative z-[2] ml-5 mt-3 space-y-2 border-l-2 border-success-border pl-4">
                                {prodis.map((prodi) => (
                                  <div key={prodi.id} className="relative">
                                    <span
                                      aria-hidden="true"
                                      className="absolute -left-4 top-1/2 h-0.5 w-4 -translate-y-1/2 bg-success-border"
                                    />
                                    <OrgNodeCard
                                      unit={prodi}
                                      variant="compact"
                                      selected={selectedUnitId === prodi.id}
                                      nodeRef={refMap.get(prodi.id)}
                                      onSelect={onSelectUnit}
                                    />
                                  </div>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {/* ==================== TIER 4: UNIT PELAKSANA TEKNIS (UPT) ==================== */}
                {tiers.upts.length > 0 ? (
                  <section aria-label="Unit Pelaksana Teknis" className="relative w-full pt-2">
                    <div className="mb-8 flex flex-col items-center">
                      <div
                        ref={uptHubRef}
                        className="relative z-[2] rounded-md border border-warning-border bg-card px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-warning-fg shadow-2xs"
                      >
                        Unit Pelaksana Teknis (UPT)
                      </div>
                    </div>

                    <div
                      className={cn(
                        'grid gap-3',
                        tiers.upts.length <= 4
                          ? 'grid-cols-4'
                          : tiers.upts.length === 5
                            ? 'grid-cols-5'
                            : 'grid-cols-6',
                      )}
                    >
                      {tiers.upts.map((upt) => (
                        <OrgNodeCard
                          key={upt.id}
                          unit={upt}
                          selected={selectedUnitId === upt.id}
                          subCount={childrenByParent.get(upt.id)?.length ?? 0}
                          nodeRef={refMap.get(upt.id)}
                          onSelect={onSelectUnit}
                          onDrillDown={onDrillDown}
                        />
                      ))}
                    </div>
                  </section>
                ) : null}

                {/* ==================== TIER 5: LEMBAGA & UNIT PENDUKUNG LAINNYA ==================== */}
                {tiers.others.length > 0 ? (
                  <section aria-label="Lembaga dan Unit Pendukung" className="relative w-full pt-2">
                    <div className="mb-8 flex flex-col items-center">
                      <div
                        ref={otherHubRef}
                        className="relative z-[2] rounded-md border border-border bg-card px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground shadow-2xs"
                      >
                        Lembaga & Unit Pendukung
                      </div>
                    </div>

                    <div className="mx-auto grid max-w-4xl grid-cols-3 gap-3.5">
                      {tiers.others.map((unit) => (
                        <OrgNodeCard
                          key={unit.id}
                          unit={unit}
                          selected={selectedUnitId === unit.id}
                          subCount={childrenByParent.get(unit.id)?.length ?? 0}
                          nodeRef={refMap.get(unit.id)}
                          onSelect={onSelectUnit}
                          onDrillDown={onDrillDown}
                        />
                      ))}
                    </div>
                  </section>
                ) : null}

                {/* ==================== ANIMATED BEAMS (GARIS KOMANDO & GARIS KOORDINASI) ==================== */}

                {/* 1. Garis Koordinasi (Putus-putus): REKTORAT ┄┄ SPMI & REKTORAT ┄┄ SENAT */}
                {tiers.spmi && refMap.get(rootUnit.id) && refMap.get(tiers.spmi.id) ? (
                  <AnimatedBeam
                    containerRef={containerRef}
                    fromRef={refMap.get(rootUnit.id)!}
                    toRef={refMap.get(tiers.spmi.id)!}
                    fromAnchor="left"
                    toAnchor="right"
                    pathType="orthogonal"
                    dashed
                    duration={3.2}
                    beamLength={20}
                    pathWidth={1.75}
                    pathOpacity={0.45}
                    gradientStartColor="#8b8cf8"
                    gradientStopColor="#8b8cf8"
                    animated={animated}
                  />
                ) : null}

                {tiers.senat && refMap.get(rootUnit.id) && refMap.get(tiers.senat.id) ? (
                  <AnimatedBeam
                    containerRef={containerRef}
                    fromRef={refMap.get(rootUnit.id)!}
                    toRef={refMap.get(tiers.senat.id)!}
                    fromAnchor="right"
                    toAnchor="left"
                    pathType="orthogonal"
                    dashed
                    duration={3.2}
                    delay={0.4}
                    beamLength={20}
                    pathWidth={1.75}
                    pathOpacity={0.45}
                    gradientStartColor="#8b8cf8"
                    gradientStopColor="#8b8cf8"
                    animated={animated}
                  />
                ) : null}

                {/* 2. Garis Komando: REKTORAT → Sekretariat/Humas (kanan) */}
                {tiers.sekretariatBiro.map((biro, idx) => {
                  const fromRef = refMap.get(rootUnit.id);
                  const toRef = refMap.get(biro.id);
                  if (!fromRef || !toRef) return null;
                  return (
                    <AnimatedBeam
                      key={`sekret-${biro.id}`}
                      containerRef={containerRef}
                      fromRef={fromRef}
                      toRef={toRef}
                      fromAnchor="bottom"
                      toAnchor="left"
                      pathType="orthogonal"
                      midRatio={0.22 + idx * 0.12}
                      duration={2.8}
                      delay={0.2 * idx}
                      beamLength={18}
                      pathWidth={1.6}
                      pathOpacity={0.3}
                      gradientStartColor="#d99b43"
                      gradientStopColor="#d99b43"
                      animated={animated}
                    />
                  );
                })}

                {/* 3. Garis Komando: REKTORAT → WAKIL REKTOR I & II */}
                {tiers.wareks.map((warek, idx) => {
                  const fromRef = refMap.get(rootUnit.id);
                  const toRef = refMap.get(warek.id);
                  if (!fromRef || !toRef) return null;
                  return (
                    <AnimatedBeam
                      key={`warek-${warek.id}`}
                      containerRef={containerRef}
                      fromRef={fromRef}
                      toRef={toRef}
                      fromAnchor="bottom"
                      toAnchor="top"
                      pathType="orthogonal"
                      midRatio={0.62}
                      duration={2.4}
                      delay={idx * 0.3}
                      beamLength={20}
                      pathWidth={2}
                      pathOpacity={0.34}
                      gradientStartColor="#639cf5"
                      gradientStopColor="#639cf5"
                      animated={animated}
                    />
                  );
                })}

                {/* 4. Garis Komando: WAKIL REKTOR → BIRO DI BAWAHNYA */}
                {tiers.wareks.flatMap((warek, wIdx) =>
                  (childrenByParent.get(warek.id) ?? []).map((biro, bIdx) => {
                    const fromRef = refMap.get(warek.id);
                    const toRef = refMap.get(biro.id);
                    if (!fromRef || !toRef) return null;
                    return (
                      <AnimatedBeam
                        key={`biro-${warek.id}-${biro.id}`}
                        containerRef={containerRef}
                        fromRef={fromRef}
                        toRef={toRef}
                        fromAnchor="bottom"
                        toAnchor="top"
                        pathType="orthogonal"
                        midRatio={0.5}
                        duration={2.2}
                        delay={0.25 * (wIdx * 2 + bIdx)}
                        beamLength={22}
                        pathWidth={1.75}
                        pathOpacity={0.32}
                        gradientStartColor="#639cf5"
                        gradientStopColor="#d99b43"
                        animated={animated}
                      />
                    );
                  }),
                )}

                {/* 5. Batang Utama Tengah: REKTORAT → Hub Fakultas → Hub UPT → Hub Pendukung */}
                {tiers.faculties.length > 0 && refMap.get(rootUnit.id) ? (
                  <AnimatedBeam
                    containerRef={containerRef}
                    fromRef={refMap.get(rootUnit.id)!}
                    toRef={facultyHubRef}
                    fromAnchor="bottom"
                    toAnchor="top"
                    pathType="orthogonal"
                    duration={3.0}
                    beamLength={16}
                    pathWidth={2}
                    pathOpacity={0.3}
                    gradientStartColor="#639cf5"
                    gradientStopColor="#34b88a"
                    animated={animated}
                  />
                ) : null}

                {/* 6. Hub Fakultas → 3 Fakultas (FESH, FIT, FITH) */}
                {tiers.faculties.map((fakultas, idx) => {
                  const toRef = refMap.get(fakultas.id);
                  if (!toRef) return null;
                  return (
                    <AnimatedBeam
                      key={`fak-${fakultas.id}`}
                      containerRef={containerRef}
                      fromRef={facultyHubRef}
                      toRef={toRef}
                      fromAnchor="bottom"
                      toAnchor="top"
                      pathType="orthogonal"
                      midRatio={0.5}
                      duration={2.4}
                      delay={idx * 0.25}
                      beamLength={20}
                      pathWidth={1.85}
                      pathOpacity={0.34}
                      gradientStartColor="#34b88a"
                      gradientStopColor="#34b88a"
                      animated={animated}
                    />
                  );
                })}

                {/* 7. Hub UPT → Seluruh UPT dalam 1 baris bersih */}
                {tiers.upts.map((upt, idx) => {
                  const toRef = refMap.get(upt.id);
                  if (!toRef) return null;
                  return (
                    <AnimatedBeam
                      key={`upt-${upt.id}`}
                      containerRef={containerRef}
                      fromRef={uptHubRef}
                      toRef={toRef}
                      fromAnchor="bottom"
                      toAnchor="top"
                      pathType="orthogonal"
                      midRatio={0.5}
                      duration={2.5}
                      delay={(idx % 6) * 0.2}
                      beamLength={18}
                      pathWidth={1.6}
                      pathOpacity={0.28}
                      gradientStartColor="#d99b43"
                      gradientStopColor="#d99b43"
                      animated={animated}
                    />
                  );
                })}

                {/* 8. Hub Pendukung → Unit Pendukung Lainnya */}
                {tiers.others.map((unit, idx) => {
                  const toRef = refMap.get(unit.id);
                  if (!toRef) return null;
                  return (
                    <AnimatedBeam
                      key={`other-${unit.id}`}
                      containerRef={containerRef}
                      fromRef={otherHubRef}
                      toRef={toRef}
                      fromAnchor="bottom"
                      toAnchor="top"
                      pathType="orthogonal"
                      midRatio={0.5}
                      duration={2.5}
                      delay={idx * 0.25}
                      beamLength={18}
                      pathWidth={1.6}
                      pathOpacity={0.28}
                      gradientStartColor={getBeamColorForUnit(unit.type)}
                      gradientStopColor={getBeamColorForUnit(unit.type)}
                      animated={animated}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Keterangan / Legenda Resmi */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-5 py-3 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-5">
            <span className="inline-flex items-center gap-2 font-medium text-foreground">
              <span className="inline-block h-0.5 w-7 bg-primary" />
              Garis Komando
            </span>
            <span className="inline-flex items-center gap-2 font-medium text-foreground">
              <span className="inline-block h-0 w-7 border-t-2 border-dashed border-violet" />
              Garis Koordinasi
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-chart-unit-rectorate" />
              Rektorat & Pimpinan
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-chart-unit-faculty" />
              Fakultas & Prodi
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-chart-unit-bureau" />
              Lembaga (SPMI / Senat / LSP)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-chart-unit-prodi" />
              Biro, UPT & Pendukung
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ======================== MODE 2: FOKUS CABANG (DRILL-DOWN) ========================

interface FocusBranchCanvasProps {
  parentUnit: UnitNode;
  childUnits: readonly UnitNode[];
  childrenByParent: Map<number | null, UnitNode[]>;
  selectedUnitId: number | null;
  animated: boolean;
  onSelectUnit: (unit: UnitNode) => void;
  onDrillDown: (unit: UnitNode) => void;
}

function FocusBranchCanvas({
  parentUnit,
  childUnits,
  childrenByParent,
  selectedUnitId,
  animated,
  onSelectUnit,
  onDrillDown,
}: FocusBranchCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const parentRef = useRef<HTMLButtonElement>(null);

  const childRefs = useMemo<Array<RefObject<HTMLButtonElement | null>>>(
    () => childUnits.map(() => createRef<HTMLButtonElement>()),
    [childUnits],
  );

  return (
    <Card className="isolate overflow-hidden">
      <CardContent className="p-0">
        <div className="dms-scroll-smooth overflow-x-auto bg-muted/10 p-6 sm:p-8">
          <div
            ref={containerRef}
            className="relative mx-auto flex min-h-[320px] min-w-[640px] max-w-6xl flex-col items-center justify-between gap-14 py-2"
          >
            {/* Node Induk (Top) */}
            <OrgNodeCard
              unit={parentUnit}
              variant="root"
              selected={selectedUnitId === parentUnit.id}
              nodeRef={parentRef}
              onSelect={onSelectUnit}
            />

            {/* Daftar Sub-Unit Langsung (Bottom) */}
            {childUnits.length === 0 ? (
              <div className="relative z-[2] rounded-lg border border-dashed border-border bg-muted/20 px-6 py-4 text-xs text-muted-foreground">
                Tidak ada sub-unit langsung yang sesuai filter pada cabang ini.
              </div>
            ) : (
              <div
                className={cn(
                  'relative z-[2] grid w-full gap-3.5',
                  childUnits.length === 1
                    ? 'max-w-xs grid-cols-1'
                    : childUnits.length === 2
                      ? 'max-w-xl grid-cols-2'
                      : childUnits.length === 3
                        ? 'max-w-4xl grid-cols-3'
                        : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4',
                )}
              >
                {childUnits.map((child, idx) => (
                  <OrgNodeCard
                    key={child.id}
                    unit={child}
                    selected={selectedUnitId === child.id}
                    subCount={childrenByParent.get(child.id)?.length ?? 0}
                    nodeRef={childRefs[idx]}
                    onSelect={onSelectUnit}
                    onDrillDown={onDrillDown}
                  />
                ))}
              </div>
            )}

            {/* AnimatedBeams Orthogonal dari Induk ke setiap Sub-Unit */}
            {childUnits.map((child, idx) => {
              const color = getBeamColorForUnit(child.type);
              const ref = childRefs[idx];
              if (!ref) return null;
              return (
                <AnimatedBeam
                  key={`${parentUnit.id}-${child.id}`}
                  containerRef={containerRef}
                  fromRef={parentRef}
                  toRef={ref}
                  fromAnchor="bottom"
                  toAnchor="top"
                  pathType="orthogonal"
                  midRatio={0.5}
                  delay={(idx % 6) * 0.22}
                  duration={2.2}
                  beamLength={18}
                  pathWidth={1.75}
                  pathOpacity={0.28}
                  gradientStartColor={color}
                  gradientStopColor={color}
                  animated={animated}
                />
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
