import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BulkIssueResearchPermitInput,
  IssueResearchPermitInput,
  ResearchPermitStatus,
  SubmitPublicResearchPermitInput,
} from '@dms/shared';
import { apiClient } from '@/lib/api-client';
import { API_BASE_URL } from '@/lib/env';

export const researchPermitQueryKeys = {
  publicProdis: ['public', 'research-permits', 'prodis'] as const,
  publicTrack: (code: string, nim: string) =>
    ['public', 'research-permits', 'track', code, nim] as const,
  adminAll: ['admin', 'research-permits'] as const,
  adminList: (params: Record<string, string | number | undefined>) =>
    ['admin', 'research-permits', 'list', params] as const,
  adminTemplates: ['admin', 'research-permits', 'templates'] as const,
};

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message || fallback;
  } catch {
    return fallback;
  }
}

export function getPublicPermitDownloadUrl(code: string, nim: string): string {
  const qs = new URLSearchParams({ code, nim }).toString();
  return `${API_BASE_URL}/api/v1/public/research-permits/download?${qs}`;
}

export function getUnitTemplateDownloadUrl(unitId: number): string {
  return `${API_BASE_URL}/api/v1/research-permits/templates/${unitId}/download`;
}

export function getStudentPortalQrUrl(download = false): string {
  return `${API_BASE_URL}/api/v1/research-permits/portal-qr${download ? '?download=1' : ''}`;
}

export function useStudentPortalQrQuery(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'research-permits', 'portal-qr'] as const,
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const res = await fetch(getStudentPortalQrUrl(false), {
        credentials: 'include',
        headers: { accept: 'application/json' },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal membuat QR Code portal mahasiswa'));
      const body = (await res.json()) as { data: { portalUrl: string; dataUrl: string } };
      return body.data;
    },
  });
}

export function usePublicProdisQuery() {
  return useQuery({
    queryKey: researchPermitQueryKeys.publicProdis,
    queryFn: async () => {
      const res = await apiClient.api.v1.public['research-permits'].prodis.$get();
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat daftar program studi'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useSubmitPublicPermitMutation() {
  return useMutation({
    mutationFn: async (input: SubmitPublicResearchPermitInput) => {
      const res = await apiClient.api.v1.public['research-permits'].$post({ json: input });
      if (!res.ok)
        throw new Error(await readError(res, 'Gagal mengirim permohonan izin penelitian'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useTrackPublicPermitQuery(code: string, nim: string) {
  const cleanCode = code.trim();
  const cleanNim = nim.trim();
  return useQuery({
    queryKey: researchPermitQueryKeys.publicTrack(cleanCode, cleanNim),
    enabled: cleanCode.length >= 6 && cleanNim.length >= 4,
    retry: false,
    queryFn: async () => {
      const res = await apiClient.api.v1.public['research-permits'].track.$get({
        query: { code: cleanCode, nim: cleanNim },
      });
      if (!res.ok) throw new Error(await readError(res, 'Permohonan tidak ditemukan'));
      const body = await res.json();
      return body.data;
    },
  });
}

export interface AdminPermitFilter {
  page: number;
  limit?: number;
  q?: string;
  status?: ResearchPermitStatus;
  unitId?: number;
}

export function useAdminPermitsQuery(params: AdminPermitFilter) {
  return useQuery({
    queryKey: researchPermitQueryKeys.adminList({ ...params }),
    queryFn: async () => {
      const res = await apiClient.api.v1['research-permits'].$get({
        query: {
          page: String(params.page),
          limit: String(params.limit ?? 20),
          ...(params.q ? { q: params.q } : {}),
          ...(params.status ? { status: params.status } : {}),
          ...(params.unitId ? { unitId: String(params.unitId) } : {}),
        },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat antrean izin penelitian'));
      return res.json();
    },
  });
}

export function useIssueSinglePermitMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: IssueResearchPermitInput }) => {
      const res = await apiClient.api.v1['research-permits'][':id'].issue.$post({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menerbitkan surat izin penelitian'));
      const body = await res.json();
      return body.data;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: researchPermitQueryKeys.adminAll });
    },
  });
}

export function useBulkIssuePermitsMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: BulkIssueResearchPermitInput) => {
      const res = await apiClient.api.v1['research-permits']['bulk-issue'].$post({ json: input });
      if (!res.ok)
        throw new Error(await readError(res, 'Gagal menerbitkan massal izin penelitian'));
      const body = await res.json();
      return body.data;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: researchPermitQueryKeys.adminAll });
    },
  });
}

export function useRejectPermitMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, rejectionReason }: { id: number; rejectionReason: string }) => {
      const res = await apiClient.api.v1['research-permits'][':id'].reject.$post({
        param: { id: String(id) },
        json: { rejectionReason },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menolak permohonan'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: researchPermitQueryKeys.adminAll });
    },
  });
}

export function useDeletePermitMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1['research-permits'][':id'].$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menghapus permohonan'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: researchPermitQueryKeys.adminAll });
    },
  });
}

export function useUnitTemplatesQuery() {
  return useQuery({
    queryKey: researchPermitQueryKeys.adminTemplates,
    queryFn: async () => {
      const res = await apiClient.api.v1['research-permits'].templates.$get();
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat daftar template unit'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useUploadUnitTemplateMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ unitId, file }: { unitId: number; file: File }) => {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${API_BASE_URL}/api/v1/research-permits/templates/${unitId}`, {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mengunggah template .docx'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: researchPermitQueryKeys.adminAll });
    },
  });
}

export function useDeleteUnitTemplateMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (unitId: number) => {
      const res = await apiClient.api.v1['research-permits'].templates[':unitId'].$delete({
        param: { unitId: String(unitId) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menghapus template unit'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: researchPermitQueryKeys.adminAll });
    },
  });
}
