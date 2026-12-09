import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  or,
  type SQL,
} from 'drizzle-orm';
import {
  academicYears,
  documentCategories,
  documents,
  landingPageSettings,
  postCategories,
  posts,
  units,
} from '@dms/db/schema';
import {
  PERMISSIONS,
  type PublicDocumentsQuery,
  type UpdateLandingPageSettingsInput,
} from '@dms/shared';
import { recordAuditLog } from '../../core/audit/audit-logger.js';
import type { ClientMeta } from '../../core/auth/middleware.js';
import { db } from '../../core/db.js';
import { ForbiddenError } from '../../core/errors/app-error.js';
import { deleteStorageFile, writeStorageFile } from '../../core/files/storage.js';
import {
  compressImageToWebpLadder,
  validateImageBuffer,
} from '../../core/media/image-compressor.js';
import { hasPermission, type AuthUserContext } from '../../core/policy/access-policy.js';
import { evaluateAssessorWindow } from '../borang/assessor-portal.service.js';
import { getTodayDateWib, isAccreditationPubliclyVisible } from './accreditation-visibility.js';

function toPublicMediaUrl(relPath: string | null): string | null {
  if (!relPath) return null;
  if (relPath.startsWith('http://') || relPath.startsWith('https://')) return relPath;
  return `/api/v1/public/media/${relPath.replace(/^\/+/, '')}`;
}

export async function getOrCreateLandingPageSettings() {
  const [existing] = await db
    .select()
    .from(landingPageSettings)
    .orderBy(asc(landingPageSettings.id))
    .limit(1);

  if (existing) {
    return {
      ...existing,
      universityLogoUrl: toPublicMediaUrl(existing.universityLogoPath),
      faviconUrl: toPublicMediaUrl(existing.faviconPath),
      heroBannerUrl: toPublicMediaUrl(existing.heroBannerPath),
    };
  }

  const [created] = await db.insert(landingPageSettings).values({}).returning();
  if (!created) throw new Error('Gagal menginisialisasi pengaturan landing page.');
  return {
    ...created,
    universityLogoUrl: toPublicMediaUrl(created.universityLogoPath),
    faviconUrl: toPublicMediaUrl(created.faviconPath),
    heroBannerUrl: toPublicMediaUrl(created.heroBannerPath),
  };
}

export async function updateLandingPageSettings(
  input: UpdateLandingPageSettingsInput,
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  if (!hasPermission(actor, PERMISSIONS.CMS_MANAGE_LANDING_PAGE)) {
    throw new ForbiddenError('Anda tidak memiliki izin mengelola CMS Landing Page.');
  }

  const current = await getOrCreateLandingPageSettings();

  const [updated] = await db
    .update(landingPageSettings)
    .set({
      ...input,
      updatedAt: new Date(),
    })
    .where(eq(landingPageSettings.id, current.id))
    .returning();

  await recordAuditLog({
    logName: 'cms_audit',
    event: 'landing_page_updated',
    description: `${actor.name} memperbarui pengaturan CMS Landing Page`,
    subjectType: 'landing_page_settings',
    subjectId: current.id,
    newValues: input as Record<string, unknown>,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return {
    ...(updated ?? current),
    universityLogoUrl: toPublicMediaUrl((updated ?? current).universityLogoPath),
    faviconUrl: toPublicMediaUrl((updated ?? current).faviconPath),
    heroBannerUrl: toPublicMediaUrl((updated ?? current).heroBannerPath),
  };
}

export async function uploadLandingAsset(
  field: 'logo' | 'favicon' | 'banner',
  file: { buffer: Buffer; fileName: string },
  actor: AuthUserContext,
  meta: ClientMeta,
) {
  if (!hasPermission(actor, PERMISSIONS.CMS_MANAGE_LANDING_PAGE)) {
    throw new ForbiddenError('Anda tidak memiliki izin mengelola CMS Landing Page.');
  }

  await validateImageBuffer(file.buffer, file.fileName);
  const compressed = await compressImageToWebpLadder(file.buffer);
  const current = await getOrCreateLandingPageSettings();

  const relPath = `cms/${field}-${Date.now()}.webp`;
  await writeStorageFile('public', relPath, compressed.mainBuffer);

  let oldPath: string | null = null;
  await db.transaction(async (tx) => {
    const [latest] = await tx
      .select({
        id: landingPageSettings.id,
        universityLogoPath: landingPageSettings.universityLogoPath,
        faviconPath: landingPageSettings.faviconPath,
        heroBannerPath: landingPageSettings.heroBannerPath,
      })
      .from(landingPageSettings)
      .where(eq(landingPageSettings.id, current.id))
      .limit(1);

    oldPath =
      field === 'logo'
        ? (latest?.universityLogoPath ?? null)
        : field === 'favicon'
          ? (latest?.faviconPath ?? null)
          : (latest?.heroBannerPath ?? null);

    await tx
      .update(landingPageSettings)
      .set({
        ...(field === 'logo'
          ? { universityLogoPath: relPath }
          : field === 'favicon'
            ? { faviconPath: relPath }
            : { heroBannerPath: relPath }),
        updatedAt: new Date(),
      })
      .where(eq(landingPageSettings.id, current.id));
  });

  if (oldPath && oldPath !== relPath) {
    await deleteStorageFile('public', oldPath);
  }

  await recordAuditLog({
    logName: 'cms_audit',
    event: `landing_${field}_uploaded`,
    description: `${actor.name} mengunggah ${field} baru untuk CMS Landing Page`,
    subjectType: 'landing_page_settings',
    subjectId: current.id,
    context: { causerId: actor.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });

  return getOrCreateLandingPageSettings();
}

export async function getPublicLandingPayload() {
  const settings = await getOrCreateLandingPageSettings();
  const now = new Date();
  const todayWib = getTodayDateWib(now);

  const [
    accreditedUnitRows,
    latestPostRows,
    pubDocCount,
    pubPostCount,
    filterUnits,
    filterCats,
    filterYears,
  ] = await Promise.all([
    db
      .select({
        id: units.id,
        code: units.code,
        name: units.name,
        type: units.type,
        degreeLevel: units.degreeLevel,
        accreditationGrade: units.accreditationGrade,
        accreditationBody: units.accreditationBody,
        accreditationInstrument: units.accreditationInstrument,
        accreditationSkNumber: units.accreditationSkNumber,
        accreditationExpiredDate: units.accreditationExpiredDate,
        isAssessorAccessActive: units.isAssessorAccessActive,
        assessorAccessStart: units.assessorAccessStart,
        assessorAccessEnd: units.assessorAccessEnd,
        isActive: units.isActive,
        deletedAt: units.deletedAt,
      })
      .from(units)
      .where(
        and(
          eq(units.isActive, true),
          isNull(units.deletedAt),
          isNotNull(units.accreditationGrade),
          isNotNull(units.accreditationExpiredDate),
          gte(units.accreditationExpiredDate, todayWib),
        ),
      )
      .orderBy(asc(units.materializedPath), asc(units.name)),
    db
      .select({
        id: posts.id,
        title: posts.title,
        slug: posts.slug,
        excerpt: posts.excerpt,
        period: posts.period,
        thumbnailUrl: posts.thumbnailUrl,
        publishedAt: posts.publishedAt,
        viewsCount: posts.viewsCount,
        photosCount: posts.photosCount,
        categoryName: postCategories.name,
        categorySlug: postCategories.slug,
        categoryColor: postCategories.color,
        unitCode: units.code,
      })
      .from(posts)
      .innerJoin(postCategories, eq(posts.postCategoryId, postCategories.id))
      .innerJoin(units, eq(posts.unitId, units.id))
      .where(and(eq(posts.status, 'published'), isNull(posts.deletedAt)))
      .orderBy(desc(posts.isPinned), desc(posts.isFeatured), desc(posts.publishedAt))
      .limit(settings.newsMaxItems),
    db
      .select({ total: count() })
      .from(documents)
      .where(
        and(
          eq(documents.visibility, 'public'),
          inArray(documents.status, ['approved', 'archived']),
          isNull(documents.deletedAt),
        ),
      ),
    db
      .select({ total: count() })
      .from(posts)
      .where(and(eq(posts.status, 'published'), isNull(posts.deletedAt))),
    db
      .select({ id: units.id, code: units.code, name: units.name })
      .from(units)
      .where(and(eq(units.isActive, true), isNull(units.deletedAt)))
      .orderBy(asc(units.materializedPath)),
    db
      .select({
        id: documentCategories.id,
        code: documentCategories.code,
        name: documentCategories.name,
      })
      .from(documentCategories)
      .where(eq(documentCategories.isActive, true))
      .orderBy(asc(documentCategories.name)),
    db
      .select({ id: academicYears.id, name: academicYears.name })
      .from(academicYears)
      .orderBy(desc(academicYears.id)),
  ]);

  // Filter lapis kedua (trim string kosong & konsistensi tanggal WIB)
  const accreditedUnits = accreditedUnitRows.filter((u) => isAccreditationPubliclyVisible(u, now));

  return {
    settings,
    stats: {
      publicDocuments: Number(pubDocCount[0]?.total ?? 0),
      publishedPosts: Number(pubPostCount[0]?.total ?? 0),
      accreditedUnits: accreditedUnits.length,
    },
    accreditationShowcase: accreditedUnits.map((u) => {
      const win = evaluateAssessorWindow({
        isActive: u.isAssessorAccessActive,
        startDate: u.assessorAccessStart,
        endDate: u.assessorAccessEnd,
      });
      return {
        id: u.id,
        code: u.code,
        name: u.name,
        type: u.type,
        degreeLevel: u.degreeLevel,
        accreditationGrade: u.accreditationGrade,
        accreditationBody: u.accreditationBody,
        accreditationInstrument: u.accreditationInstrument,
        accreditationSkNumber: u.accreditationSkNumber,
        accreditationExpiredDate: u.accreditationExpiredDate,
        assessorPortalOpen: win.allowed,
      };
    }),
    latestPosts: latestPostRows.map((p) => ({
      ...p,
      thumbnailUrl: toPublicMediaUrl(p.thumbnailUrl),
    })),
    documentFilters: {
      units: filterUnits,
      categories: filterCats,
      academicYears: filterYears,
    },
  };
}

export async function searchPublicDocuments(query: PublicDocumentsQuery) {
  const conditions: SQL[] = [
    eq(documents.visibility, 'public'),
    inArray(documents.status, ['approved', 'archived']),
    isNull(documents.deletedAt),
  ];

  if (query.unitId) conditions.push(eq(documents.unitId, query.unitId));
  if (query.categoryId) conditions.push(eq(documents.documentCategoryId, query.categoryId));
  if (query.academicYearId) conditions.push(eq(documents.academicYearId, query.academicYearId));
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(documents.title, pattern),
        ilike(documents.documentNumber, pattern),
        ilike(documents.description, pattern),
      ) as SQL,
    );
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [countRow, rows] = await Promise.all([
    db.select({ total: count() }).from(documents).where(whereClause),
    db
      .select({
        uuid: documents.uuid,
        documentNumber: documents.documentNumber,
        title: documents.title,
        issuedDate: documents.issuedDate,
        expiredDate: documents.expiredDate,
        status: documents.status,
        viewsCount: documents.viewsCount,
        downloadsCount: documents.downloadsCount,
        unitCode: units.code,
        unitName: units.name,
        categoryName: documentCategories.name,
        academicYearName: academicYears.name,
      })
      .from(documents)
      .innerJoin(units, eq(documents.unitId, units.id))
      .innerJoin(documentCategories, eq(documents.documentCategoryId, documentCategories.id))
      .leftJoin(academicYears, eq(documents.academicYearId, academicYears.id))
      .where(whereClause)
      .orderBy(desc(documents.issuedDate), desc(documents.createdAt))
      .limit(query.limit)
      .offset(offset),
  ]);

  const total = Number(countRow[0]?.total ?? 0);
  return {
    items: rows,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}
