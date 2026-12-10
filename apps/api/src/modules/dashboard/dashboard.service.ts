import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  documentApprovals,
  documents,
  incomingLetters,
  outgoingLetters,
  posts,
  researchPermitRequests,
  units,
  userShortcuts,
} from '@dms/db/schema';
import {
  PERMISSIONS,
  RESEARCH_PERMIT_MANAGE_PERMISSIONS,
  RESEARCH_PERMIT_VIEW_PERMISSIONS,
  type DashboardQuery,
} from '@dms/shared';
import { cacheClient } from '../../core/cache/cache-client.js';
import { db } from '../../core/db.js';
import {
  hasAnyPermission,
  hasPermission,
  isSubtreeLeader,
  isSuperAdmin,
  type AuthUserContext,
} from '../../core/policy/access-policy.js';
import { canManageCentralLetters } from '../letters/letter.policy.js';
import {
  canViewUnitActivityWidget,
  mergeUnitActivityCounts,
  resolveUnitActivityScope,
  type UnitActivityChartData,
  type UnitActivityScope,
} from './dashboard-activity.js';

const DASHBOARD_VERSION_KEY = 'dms:dashboard:stats:version';
const DASHBOARD_TTL_SECONDS = 120;

export async function bumpDashboardStatsCacheVersion(): Promise<number> {
  return cacheClient.incr(DASHBOARD_VERSION_KEY);
}

async function getDashboardStatsVersion(): Promise<string> {
  return (await cacheClient.get(DASHBOARD_VERSION_KEY)) ?? '1';
}

function buildUnitScopeSqlForTable(
  actor: AuthUserContext,
  unitIdCol:
    typeof documents.unitId | typeof incomingLetters.unitId | typeof outgoingLetters.unitId,
): SQL | undefined {
  if (isSuperAdmin(actor) || hasPermission(actor, PERMISSIONS.DOCUMENT_SCOPE_GLOBAL)) {
    return undefined;
  }
  if (isSubtreeLeader(actor) && actor.unitMaterializedPath) {
    const prefix = actor.unitMaterializedPath;
    return sql`(${units.materializedPath} = ${prefix} OR ${units.materializedPath} LIKE ${`${prefix}.%`})`;
  }
  if (actor.unitId !== null) {
    return eq(unitIdCol, actor.unitId);
  }
  return sql`FALSE`;
}

function buildActivityUnitScopeSql(
  actor: AuthUserContext,
  scope: Exclude<UnitActivityScope, 'none'>,
): SQL | undefined {
  if (scope === 'global') {
    return undefined;
  }
  if (scope === 'subtree' && actor.unitMaterializedPath) {
    const prefix = actor.unitMaterializedPath;
    return sql`(${units.materializedPath} = ${prefix} OR ${units.materializedPath} LIKE ${`${prefix}.%`})`;
  }
  if (actor.unitId !== null) {
    return eq(units.id, actor.unitId);
  }
  return sql`FALSE`;
}

export async function getTwoZoneDashboard(actor: AuthUserContext, query: DashboardQuery) {
  const now = new Date();
  const year = query.year ?? now.getFullYear();
  const month = query.month;

  // ======================== ZONA ATAS: REAL-TIME OPERATIONAL ========================
  const isCentralLetters = canManageCentralLetters(actor);
  const canViewResearchPermitQueue = hasAnyPermission(actor, [
    ...RESEARCH_PERMIT_VIEW_PERMISSIONS,
    ...RESEARCH_PERMIT_MANAGE_PERMISSIONS,
  ]);
  const todayIso = now.toISOString().slice(0, 10);
  const in30DaysIso = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const docScopeSql = buildUnitScopeSqlForTable(actor, documents.unitId);

  const [
    shortcuts,
    myTurnIncomingRow,
    pendingHumasOutRow,
    pendingPermitsRow,
    pendingApprovalsList,
    radarIncMissingRow,
    radarOutWaitingRow,
    radarDocWaitingRow,
    radarDocExpiringRow,
    radarDocExpiredRow,
  ] = await Promise.all([
    db
      .select({
        id: userShortcuts.id,
        title: userShortcuts.title,
        url: userShortcuts.url,
      })
      .from(userShortcuts)
      .where(eq(userShortcuts.userId, actor.id))
      .orderBy(asc(userShortcuts.sortOrder), asc(userShortcuts.id)),

    // Surat masuk giliran baca actor saat ini
    db
      .select({ total: count() })
      .from(incomingLetters)
      .where(
        and(
          isNull(incomingLetters.deletedAt),
          eq(incomingLetters.status, 'in_progress'),
          sql`EXISTS (
            SELECT 1 FROM incoming_letter_recipients r
            WHERE r.incoming_letter_id = ${incomingLetters.id}
              AND r.recipient_user_id = ${actor.id}
              AND r.step_order = ${incomingLetters.currentStep}
              AND r.status = 'unread'
          )`,
        ),
      ),

    isCentralLetters
      ? db
          .select({ total: count() })
          .from(outgoingLetters)
          .where(
            and(isNull(outgoingLetters.deletedAt), eq(outgoingLetters.status, 'pending_humas')),
          )
      : Promise.resolve([{ total: 0 }]),

    canViewResearchPermitQueue
      ? db
          .select({ total: count() })
          .from(researchPermitRequests)
          .where(eq(researchPermitRequests.status, 'pending_humas'))
      : Promise.resolve([{ total: 0 }]),

    // Top 5 dokumen menunggu persetujuan role actor
    actor.roles.length > 0
      ? db
          .select({
            documentId: documents.id,
            title: documents.title,
            unitCode: units.code,
            approverRole: documentApprovals.approverRole,
            stepOrder: documentApprovals.stepOrder,
            createdAt: documents.createdAt,
          })
          .from(documentApprovals)
          .innerJoin(documents, eq(documentApprovals.documentId, documents.id))
          .innerJoin(units, eq(documents.unitId, units.id))
          .where(
            and(
              eq(documentApprovals.status, 'pending'),
              eq(documents.status, 'pending'),
              isNull(documents.deletedAt),
              isSuperAdmin(actor)
                ? sql`TRUE`
                : inArray(documentApprovals.approverRole, actor.roles as string[]),
            ),
          )
          .orderBy(desc(documents.createdAt))
          .limit(5)
      : Promise.resolve([]),

    // Radar Kelengkapan Arsip (Mutually Exclusive)
    db
      .select({ total: count() })
      .from(incomingLetters)
      .innerJoin(units, eq(incomingLetters.unitId, units.id))
      .where(
        and(
          isNull(incomingLetters.deletedAt),
          isNull(incomingLetters.originalFilePath),
          isNull(incomingLetters.stampedFilePath),
          ...(isCentralLetters
            ? []
            : [
                or(
                  eq(incomingLetters.registeredBy, actor.id),
                  buildUnitScopeSqlForTable(actor, incomingLetters.unitId) ?? sql`TRUE`,
                ) as SQL,
              ]),
        ),
      ),

    db
      .select({ total: count() })
      .from(outgoingLetters)
      .innerJoin(units, eq(outgoingLetters.unitId, units.id))
      .where(
        and(
          isNull(outgoingLetters.deletedAt),
          eq(outgoingLetters.status, 'waiting_signature'),
          ...(isCentralLetters
            ? []
            : [buildUnitScopeSqlForTable(actor, outgoingLetters.unitId) ?? sql`TRUE`]),
        ),
      ),

    db
      .select({ total: count() })
      .from(documents)
      .innerJoin(units, eq(documents.unitId, units.id))
      .where(
        and(
          isNull(documents.deletedAt),
          eq(documents.status, 'waiting_signature'),
          ...(docScopeSql ? [docScopeSql] : []),
        ),
      ),

    db
      .select({ total: count() })
      .from(documents)
      .innerJoin(units, eq(documents.unitId, units.id))
      .where(
        and(
          isNull(documents.deletedAt),
          eq(documents.status, 'approved'),
          eq(documents.hasExpiry, true),
          gte(documents.expiredDate, todayIso),
          lte(documents.expiredDate, in30DaysIso),
          ...(docScopeSql ? [docScopeSql] : []),
        ),
      ),

    db
      .select({ total: count() })
      .from(documents)
      .innerJoin(units, eq(documents.unitId, units.id))
      .where(
        and(
          isNull(documents.deletedAt),
          or(
            eq(documents.status, 'expired'),
            and(
              eq(documents.status, 'approved'),
              eq(documents.hasExpiry, true),
              sql`${documents.expiredDate} < ${todayIso}`,
            ),
          ) as SQL,
          ...(docScopeSql ? [docScopeSql] : []),
        ),
      ),
  ]);

  // ======================== ZONA ANALITIK: VERSIONED STATS CACHE ========================
  const canViewUnitActivity = canViewUnitActivityWidget(actor);
  const unitActivityScope = resolveUnitActivityScope(actor);
  const effectiveActivityScope: Exclude<UnitActivityScope, 'none'> | null =
    canViewUnitActivity && unitActivityScope !== 'none' ? unitActivityScope : null;

  const cacheVer = await getDashboardStatsVersion();
  const cacheKey = `dash:v${cacheVer}:u${actor.id}:ua${effectiveActivityScope ?? 'off'}:y${year}:m${month ?? 'all'}`;
  const cachedRaw = await cacheClient.get(cacheKey);

  let analytics: {
    cached: boolean;
    year: number;
    month: number | null;
    documentOverview: {
      total: number;
      approved: number;
      pending: number;
      revision: number;
      confidential: number;
    };
    lifecycleStats: Record<string, number>;
    annualPublishedChart: Array<{ month: number; label: string; count: number }>;
    postPeriodOverview: {
      daily: number;
      weekly: number;
      monthly: number;
      pendingReview: number;
    };
    unitActivityChart: UnitActivityChartData | null;
  };

  if (cachedRaw) {
    analytics = { ...(JSON.parse(cachedRaw) as typeof analytics), cached: true };
  } else {
    const startPeriod = month
      ? new Date(Date.UTC(year, month - 1, 1))
      : new Date(Date.UTC(year, 0, 1));
    const endPeriod = month
      ? new Date(Date.UTC(year, month, 1))
      : new Date(Date.UTC(year + 1, 0, 1));

    const yearStart = new Date(Date.UTC(year, 0, 1));
    const yearEnd = new Date(Date.UTC(year + 1, 0, 1));

    const periodFilter = and(
      isNull(documents.deletedAt),
      gte(documents.createdAt, startPeriod),
      sql`${documents.createdAt} < ${endPeriod}`,
      ...(docScopeSql ? [docScopeSql] : []),
    );

    const activityUnitScopeSql = effectiveActivityScope
      ? buildActivityUnitScopeSql(actor, effectiveActivityScope)
      : undefined;

    const [
      statusRows,
      confRow,
      monthlyRows,
      postPeriodRows,
      postPendingRow,
      unitDocRows,
      unitIncomingRows,
      unitOutgoingRows,
    ] = await Promise.all([
      db
        .select({ status: documents.status, total: count() })
        .from(documents)
        .innerJoin(units, eq(documents.unitId, units.id))
        .where(periodFilter)
        .groupBy(documents.status),

      db
        .select({ total: count() })
        .from(documents)
        .innerJoin(units, eq(documents.unitId, units.id))
        .where(and(periodFilter, eq(documents.visibility, 'confidential'))),

      db
        .select({
          monthNum: sql<number>`EXTRACT(MONTH FROM ${documents.createdAt})::int`,
          total: count(),
        })
        .from(documents)
        .innerJoin(units, eq(documents.unitId, units.id))
        .where(
          and(
            isNull(documents.deletedAt),
            inArray(documents.status, ['approved', 'archived']),
            gte(documents.createdAt, yearStart),
            sql`${documents.createdAt} < ${yearEnd}`,
            ...(docScopeSql ? [docScopeSql] : []),
          ),
        )
        .groupBy(sql`EXTRACT(MONTH FROM ${documents.createdAt})::int`),

      db
        .select({ period: posts.period, total: count() })
        .from(posts)
        .where(
          and(
            isNull(posts.deletedAt),
            eq(posts.status, 'published'),
            gte(posts.createdAt, startPeriod),
            sql`${posts.createdAt} < ${endPeriod}`,
          ),
        )
        .groupBy(posts.period),

      db
        .select({ total: count() })
        .from(posts)
        .where(and(isNull(posts.deletedAt), eq(posts.status, 'pending_review'))),

      effectiveActivityScope
        ? db
            .select({
              unitId: units.id,
              unitCode: units.code,
              unitName: units.name,
              total: count(),
            })
            .from(documents)
            .innerJoin(units, eq(documents.unitId, units.id))
            .where(
              and(
                isNull(documents.deletedAt),
                isNull(units.deletedAt),
                gte(documents.createdAt, startPeriod),
                sql`${documents.createdAt} < ${endPeriod}`,
                ...(activityUnitScopeSql ? [activityUnitScopeSql] : []),
              ),
            )
            .groupBy(units.id, units.code, units.name)
        : Promise.resolve([]),

      effectiveActivityScope
        ? db
            .select({
              unitId: units.id,
              unitCode: units.code,
              unitName: units.name,
              total: count(),
            })
            .from(incomingLetters)
            .innerJoin(units, eq(incomingLetters.unitId, units.id))
            .where(
              and(
                isNull(incomingLetters.deletedAt),
                isNull(units.deletedAt),
                gte(incomingLetters.createdAt, startPeriod),
                sql`${incomingLetters.createdAt} < ${endPeriod}`,
                ...(activityUnitScopeSql ? [activityUnitScopeSql] : []),
              ),
            )
            .groupBy(units.id, units.code, units.name)
        : Promise.resolve([]),

      effectiveActivityScope
        ? db
            .select({
              unitId: units.id,
              unitCode: units.code,
              unitName: units.name,
              total: count(),
            })
            .from(outgoingLetters)
            .innerJoin(units, eq(outgoingLetters.unitId, units.id))
            .where(
              and(
                isNull(outgoingLetters.deletedAt),
                isNull(units.deletedAt),
                gte(outgoingLetters.createdAt, startPeriod),
                sql`${outgoingLetters.createdAt} < ${endPeriod}`,
                ...(activityUnitScopeSql ? [activityUnitScopeSql] : []),
              ),
            )
            .groupBy(units.id, units.code, units.name)
        : Promise.resolve([]),
    ]);

    const lifecycleStats: Record<string, number> = {
      draft: 0,
      pending: 0,
      revision: 0,
      waiting_signature: 0,
      approved: 0,
      rejected: 0,
      expired: 0,
      archived: 0,
    };
    let totalDocs = 0;
    for (const r of statusRows) {
      const n = Number(r.total);
      lifecycleStats[r.status] = n;
      totalDocs += n;
    }

    const MONTH_LABELS = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'Mei',
      'Jun',
      'Jul',
      'Agu',
      'Sep',
      'Okt',
      'Nov',
      'Des',
    ];
    const monthlyMap = new Map(monthlyRows.map((r) => [Number(r.monthNum), Number(r.total)]));
    const annualPublishedChart = MONTH_LABELS.map((label, idx) => ({
      month: idx + 1,
      label,
      count: monthlyMap.get(idx + 1) ?? 0,
    }));

    const postOverview = {
      daily: 0,
      weekly: 0,
      monthly: 0,
      pendingReview: Number(postPendingRow[0]?.total ?? 0),
    };
    for (const r of postPeriodRows) {
      if (r.period === 'daily') postOverview.daily = Number(r.total);
      else if (r.period === 'weekly') postOverview.weekly = Number(r.total);
      else if (r.period === 'monthly') postOverview.monthly = Number(r.total);
    }

    const unitActivityChart = effectiveActivityScope
      ? mergeUnitActivityCounts(
          effectiveActivityScope,
          unitDocRows,
          unitIncomingRows,
          unitOutgoingRows,
        )
      : null;

    analytics = {
      cached: false,
      year,
      month: month ?? null,
      documentOverview: {
        total: totalDocs,
        approved: lifecycleStats['approved'] ?? 0,
        pending: lifecycleStats['pending'] ?? 0,
        revision: lifecycleStats['revision'] ?? 0,
        confidential: Number(confRow[0]?.total ?? 0),
      },
      lifecycleStats,
      annualPublishedChart,
      postPeriodOverview: postOverview,
      unitActivityChart,
    };

    await cacheClient.set(cacheKey, JSON.stringify(analytics), DASHBOARD_TTL_SECONDS);
  }

  return {
    cacheDriver: cacheClient.driver,
    zoneTop: {
      shortcuts,
      alerts: {
        myTurnIncoming: Number(myTurnIncomingRow[0]?.total ?? 0),
        pendingHumasOutgoing: Number(pendingHumasOutRow[0]?.total ?? 0),
        pendingResearchPermits: Number(pendingPermitsRow[0]?.total ?? 0),
        pendingMyApprovals: pendingApprovalsList.length,
      },
      pendingApprovals: pendingApprovalsList,
      radar: {
        incomingMissingPdf: Number(radarIncMissingRow[0]?.total ?? 0),
        outgoingWaitingSignature: Number(radarOutWaitingRow[0]?.total ?? 0),
        documentsWaitingSignature: Number(radarDocWaitingRow[0]?.total ?? 0),
        documentsExpiringSoon30d: Number(radarDocExpiringRow[0]?.total ?? 0),
        documentsExpired: Number(radarDocExpiredRow[0]?.total ?? 0),
      },
    },
    zoneAnalytics: analytics,
  };
}
