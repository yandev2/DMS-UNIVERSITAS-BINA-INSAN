import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateDocumentShareInput,
  DocumentApprovalActionInput,
  DocumentStatus,
  VisibilityLevel,
} from '@dms/shared';
import { apiClient } from '@/lib/api-client';
import { API_BASE_URL } from '@/lib/env';

export const documentQueryKeys = {
  all: ['documents'] as const,
  list: (params: Record<string, string | number | boolean | undefined>) =>
    [...documentQueryKeys.all, 'list', params] as const,
  detail: (id: number) => [...documentQueryKeys.all, 'detail', id] as const,
  verify: (uuid: string) => ['verify', uuid] as const,
};

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message || fallback;
  } catch {
    return fallback;
  }
}

export function getDocumentStreamUrl(id: number): string {
  return `${API_BASE_URL}/api/v1/documents/${id}/stream`;
}

export function getDocumentDownloadUrl(id: number): string {
  return `${API_BASE_URL}/api/v1/documents/${id}/download`;
}

export function getPublicVerifyStreamUrl(uuid: string): string {
  return `${API_BASE_URL}/api/v1/verify/${uuid}/stream`;
}

export function getPublicVerifyDownloadUrl(uuid: string): string {
  return `${API_BASE_URL}/api/v1/verify/${uuid}/download`;
}

export interface DocumentsFilterParams {
  page: number;
  limit?: number;
  q?: string;
  visibility?: VisibilityLevel;
  status?: DocumentStatus;
  unitId?: number;
  documentCategoryId?: number;
  academicYearId?: number;
  isBorang?: boolean;
  hasExpiry?: boolean;
  hasFile?: boolean;
  issuedFrom?: string;
  issuedTo?: string;
  trashed?: boolean;
  pendingMyApproval?: boolean;
}

export function useDocumentsListQuery(params: DocumentsFilterParams) {
  return useQuery({
    queryKey: documentQueryKeys.list({
      page: params.page,
      limit: params.limit ?? 20,
      q: params.q,
      visibility: params.visibility,
      status: params.status,
      unitId: params.unitId,
      documentCategoryId: params.documentCategoryId,
      academicYearId: params.academicYearId,
      isBorang: params.isBorang,
      hasExpiry: params.hasExpiry,
      hasFile: params.hasFile,
      issuedFrom: params.issuedFrom,
      issuedTo: params.issuedTo,
      trashed: params.trashed,
      pendingMyApproval: params.pendingMyApproval,
    }),
    queryFn: async () => {
      const res = await apiClient.api.v1.documents.$get({
        query: {
          page: String(params.page),
          limit: String(params.limit ?? 20),
          ...(params.q ? { q: params.q } : {}),
          ...(params.visibility ? { visibility: params.visibility } : {}),
          ...(params.status ? { status: params.status } : {}),
          ...(params.unitId ? { unitId: String(params.unitId) } : {}),
          ...(params.documentCategoryId
            ? { documentCategoryId: String(params.documentCategoryId) }
            : {}),
          ...(params.academicYearId ? { academicYearId: String(params.academicYearId) } : {}),
          ...(params.isBorang !== undefined
            ? { isBorang: params.isBorang ? ('true' as const) : ('false' as const) }
            : {}),
          ...(params.hasExpiry !== undefined
            ? { hasExpiry: params.hasExpiry ? ('true' as const) : ('false' as const) }
            : {}),
          ...(params.hasFile !== undefined
            ? { hasFile: params.hasFile ? ('true' as const) : ('false' as const) }
            : {}),
          ...(params.issuedFrom ? { issuedFrom: params.issuedFrom } : {}),
          ...(params.issuedTo ? { issuedTo: params.issuedTo } : {}),
          ...(params.trashed ? { trashed: 'true' } : {}),
          ...(params.pendingMyApproval ? { pendingMyApproval: 'true' } : {}),
        },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat daftar dokumen'));
      return res.json();
    },
  });
}

export function useDocumentDetailQuery(id: number) {
  return useQuery({
    queryKey: documentQueryKeys.detail(id),
    queryFn: async () => {
      const res = await apiClient.api.v1.documents[':id'].$get({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat detail dokumen'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useCreateDocumentMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const res = await fetch(`${API_BASE_URL}/api/v1/documents`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal membuat dokumen'));
      return res.json() as Promise<{ success: true; data: { document: { id: number } } }>;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
  });
}

export function useUpdateDocumentMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const res = await fetch(`${API_BASE_URL}/api/v1/documents/${id}`, {
        method: 'PATCH',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memperbarui dokumen'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
  });
}

export function useSubmitDraftMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await apiClient.api.v1.documents[':id'].submit.$post({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mengajukan draf dokumen'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
  });
}

export function useApprovalActionMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: DocumentApprovalActionInput) => {
      const res = await apiClient.api.v1.documents[':id'].approval.$post({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memproses persetujuan'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
  });
}

export function useResubmitDocumentMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const res = await fetch(`${API_BASE_URL}/api/v1/documents/${id}/resubmit`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mengajukan ulang revisi'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
  });
}

export function useUploadFinalScanMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`${API_BASE_URL}/api/v1/documents/${id}/final-scan`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mengunggah scan TTD basah final'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
  });
}

export function useReturnToRevisionMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (note: string) => {
      const res = await apiClient.api.v1.documents[':id']['return-revision'].$post({
        param: { id: String(id) },
        json: { note },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mengembalikan ke revisi'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
  });
}

export function useDeleteDocumentMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1.documents[':id'].$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menghapus dokumen'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
  });
}

export function useRestoreDocumentMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1.documents[':id'].restore.$post({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memulihkan dokumen'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
  });
}

export function useForceDeleteDocumentMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1.documents[':id'].force.$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menghapus permanen dokumen'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
  });
}

export function useShareDocumentMutation(documentId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateDocumentShareInput) => {
      const res = await apiClient.api.v1.documents[':id'].shares.$post({
        param: { id: String(documentId) },
        json: input,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal membagikan dokumen'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: documentQueryKeys.detail(documentId) });
    },
  });
}

export function useRevokeDocumentShareMutation(documentId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (shareId: number) => {
      const res = await apiClient.api.v1.documents[':id'].shares[':shareId'].$delete({
        param: { id: String(documentId), shareId: String(shareId) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mencabut akses berbagi'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: documentQueryKeys.detail(documentId) });
    },
  });
}

export function usePublicVerifyQuery(uuid: string) {
  return useQuery({
    queryKey: documentQueryKeys.verify(uuid),
    queryFn: async () => {
      const res = await apiClient.api.v1.verify[':uuid'].$get({ param: { uuid } });
      if (!res.ok) throw new Error(await readError(res, 'Dokumen tidak ditemukan'));
      const body = await res.json();
      return body.data;
    },
    retry: false,
  });
}
