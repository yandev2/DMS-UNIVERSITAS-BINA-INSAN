import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AccreditationInstrument,
  BorangSourceType,
  ConfigureAssessorAccessInput,
} from '@dms/shared';
import { apiClient } from '@/lib/api-client';
import { API_BASE_URL } from '@/lib/env';

export const borangQueryKeys = {
  adminAll: ['admin', 'borang'] as const,
  adminList: (params: Record<string, string | number | boolean | undefined>) =>
    ['admin', 'borang', 'list', params] as const,
  adminStats: (params: Record<string, string | number | undefined>) =>
    ['admin', 'borang', 'stats', params] as const,
  assessorConfigs: ['admin', 'borang', 'assessor-configs'] as const,
  publicGate: (unitCode: string) => ['public', 'borang', 'gate', unitCode] as const,
  publicDossier: (unitCode: string, params: Record<string, string | number | undefined>) =>
    ['public', 'borang', 'dossier', unitCode, params] as const,
  publicEvidence: (uuid: string) => ['public', 'borang', 'evidence', uuid] as const,
};

export class PortalApiError extends Error {
  public readonly status: number;
  public readonly details?: Record<string, unknown>;

  constructor(message: string, status: number, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function readPortalError(res: Response, fallback: string): Promise<PortalApiError> {
  try {
    const body = (await res.json()) as {
      error?: { message?: string; details?: Record<string, unknown> };
    };
    return new PortalApiError(body.error?.message || fallback, res.status, body.error?.details);
  } catch {
    return new PortalApiError(fallback, res.status);
  }
}

export function getAdminEvidenceStreamUrl(uuid: string): string {
  return `${API_BASE_URL}/api/v1/borang/evidences/${uuid}/stream`;
}

export function getPublicEvidenceStreamUrl(uuid: string): string {
  return `${API_BASE_URL}/api/v1/public/borang/evidence/${uuid}/stream`;
}

export function getPublicEvidenceDownloadUrl(uuid: string): string {
  return `${API_BASE_URL}/api/v1/public/borang/evidence/${uuid}/download`;
}

export interface AdminBorangFilter {
  page: number;
  limit?: number;
  q?: string;
  unitId?: number;
  sourceType?: BorangSourceType;
  criterionId?: number;
  academicYearId?: number;
  instrument?: AccreditationInstrument;
  onlyEligible?: boolean;
}

export function useAdminBorangListQuery(params: AdminBorangFilter) {
  return useQuery({
    queryKey: borangQueryKeys.adminList({ ...params }),
    queryFn: async () => {
      const res = await apiClient.api.v1.borang.$get({
        query: {
          page: String(params.page),
          limit: String(params.limit ?? 20),
          ...(params.q ? { q: params.q } : {}),
          ...(params.unitId ? { unitId: String(params.unitId) } : {}),
          ...(params.sourceType ? { sourceType: params.sourceType } : {}),
          ...(params.criterionId ? { criterionId: String(params.criterionId) } : {}),
          ...(params.academicYearId ? { academicYearId: String(params.academicYearId) } : {}),
          ...(params.instrument ? { instrument: params.instrument } : {}),
          ...(params.onlyEligible !== undefined
            ? { onlyEligible: params.onlyEligible ? 'true' : 'false' }
            : {}),
        },
      });
      if (!res.ok) throw await readPortalError(res, 'Gagal memuat Bank Data Borang');
      return res.json();
    },
  });
}

export function useBorangStatsQuery(params: {
  unitId?: number;
  instrument?: AccreditationInstrument;
  academicYearId?: number;
}) {
  return useQuery({
    queryKey: borangQueryKeys.adminStats({ ...params }),
    queryFn: async () => {
      const res = await apiClient.api.v1.borang.stats.$get({
        query: {
          ...(params.unitId ? { unitId: String(params.unitId) } : {}),
          ...(params.instrument ? { instrument: params.instrument } : {}),
          ...(params.academicYearId ? { academicYearId: String(params.academicYearId) } : {}),
        },
      });
      if (!res.ok) throw await readPortalError(res, 'Gagal memuat statistik kesiapan borang');
      const body = await res.json();
      return body.data;
    },
  });
}

export function useAssessorConfigsQuery() {
  return useQuery({
    queryKey: borangQueryKeys.assessorConfigs,
    queryFn: async () => {
      const res = await apiClient.api.v1.borang['assessor-configs'].$get();
      if (!res.ok) throw await readPortalError(res, 'Gagal memuat konfigurasi portal asesor');
      const body = await res.json();
      return body.data;
    },
  });
}

export function useConfigureAssessorMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      unitId,
      input,
    }: {
      unitId: number;
      input: ConfigureAssessorAccessInput;
    }) => {
      const res = await apiClient.api.v1.borang['assessor-configs'][':unitId'].$patch({
        param: { unitId: String(unitId) },
        json: input,
      });
      if (!res.ok) throw await readPortalError(res, 'Gagal menyimpan konfigurasi portal asesor');
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: borangQueryKeys.adminAll });
    },
  });
}

export function useRebuildBorangMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await apiClient.api.v1.borang.rebuild.$post();
      if (!res.ok) throw await readPortalError(res, 'Gagal menyinkronkan ulang Bank Data Borang');
      const body = await res.json();
      return body.data;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: borangQueryKeys.adminAll });
    },
  });
}

export function usePublicAssessorGateQuery(unitCode: string) {
  return useQuery({
    queryKey: borangQueryKeys.publicGate(unitCode),
    retry: false,
    queryFn: async () => {
      const res = await apiClient.api.v1.public.borang.unit[':unitCode'].$get({
        param: { unitCode },
      });
      if (!res.ok) throw await readPortalError(res, 'Portal Asesor tidak dapat diakses');
      const body = await res.json();
      return body.data;
    },
  });
}

export function useUnlockAssessorMutation(unitCode: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (passcode: string) => {
      const res = await apiClient.api.v1.public.borang.unit[':unitCode'].unlock.$post({
        param: { unitCode },
        json: { passcode },
      });
      if (!res.ok) throw await readPortalError(res, 'Passcode tidak valid');
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: borangQueryKeys.publicGate(unitCode) });
      await qc.invalidateQueries({ queryKey: ['public', 'borang', 'dossier', unitCode] });
    },
  });
}

export function usePublicAssessorDossierQuery(
  unitCode: string,
  params: {
    page: number;
    q?: string;
    criterionId?: number;
    academicYearId?: number;
    sourceType?: BorangSourceType;
  },
  enabled: boolean,
) {
  return useQuery({
    queryKey: borangQueryKeys.publicDossier(unitCode, { ...params }),
    enabled,
    retry: false,
    queryFn: async () => {
      const res = await apiClient.api.v1.public.borang.unit[':unitCode'].evidences.$get({
        param: { unitCode },
        query: {
          page: String(params.page),
          limit: '24',
          ...(params.q ? { q: params.q } : {}),
          ...(params.criterionId ? { criterionId: String(params.criterionId) } : {}),
          ...(params.academicYearId ? { academicYearId: String(params.academicYearId) } : {}),
          ...(params.sourceType ? { sourceType: params.sourceType } : {}),
        },
      });
      if (!res.ok) throw await readPortalError(res, 'Gagal memuat dossier bukti borang');
      const body = await res.json();
      return body.data;
    },
  });
}

export function usePublicEvidenceDetailQuery(uuid: string) {
  return useQuery({
    queryKey: borangQueryKeys.publicEvidence(uuid),
    retry: false,
    queryFn: async () => {
      const res = await apiClient.api.v1.public.borang.evidence[':uuid'].$get({
        param: { uuid },
      });
      if (!res.ok) throw await readPortalError(res, 'Bukti borang tidak dapat diakses');
      const body = await res.json();
      return body.data;
    },
  });
}
