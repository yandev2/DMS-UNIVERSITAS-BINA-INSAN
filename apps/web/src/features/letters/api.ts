import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CorrespondenceLetterType,
  IncomingLetterStatus,
  LetterPriority,
  OutgoingLetterStatus,
  QuickTakeNumberInput,
  ReviewOutgoingLetterInput,
  UpdateIncomingLetterInput,
  UpdateOutgoingLetterInput,
} from '@dms/shared';
import { apiClient } from '@/lib/api-client';
import { API_BASE_URL } from '@/lib/env';

export const letterQueryKeys = {
  incomingAll: ['incoming-letters'] as const,
  incomingList: (params: Record<string, string | number | boolean | undefined>) =>
    [...letterQueryKeys.incomingAll, 'list', params] as const,
  incomingDetail: (id: number) => [...letterQueryKeys.incomingAll, 'detail', id] as const,
  recipientCandidates: ['incoming-letters', 'recipient-candidates'] as const,
  outgoingAll: ['outgoing-letters'] as const,
  outgoingList: (params: Record<string, string | number | boolean | undefined>) =>
    [...letterQueryKeys.outgoingAll, 'list', params] as const,
  outgoingDetail: (id: number) => [...letterQueryKeys.outgoingAll, 'detail', id] as const,
  previewNumber: (unitId?: number, letterDate?: string) =>
    ['outgoing-letters', 'preview-number', unitId, letterDate] as const,
  correspondenceSearch: (q: string) => ['correspondence', 'search', q] as const,
};

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message || fallback;
  } catch {
    return fallback;
  }
}

export function getIncomingStreamUrl(id: number): string {
  return `${API_BASE_URL}/api/v1/incoming-letters/${id}/stream`;
}

export function getIncomingDownloadUrl(id: number): string {
  return `${API_BASE_URL}/api/v1/incoming-letters/${id}/download`;
}

export function getOutgoingStreamUrl(id: number): string {
  return `${API_BASE_URL}/api/v1/outgoing-letters/${id}/stream`;
}

export function getOutgoingDownloadUrl(id: number): string {
  return `${API_BASE_URL}/api/v1/outgoing-letters/${id}/download`;
}

export function getOutgoingDownloadWordUrl(id: number): string {
  return `${API_BASE_URL}/api/v1/outgoing-letters/${id}/download-word`;
}

export interface IncomingListFilter {
  page: number;
  limit?: number;
  q?: string;
  status?: IncomingLetterStatus;
  priority?: LetterPriority;
  unitId?: number;
  academicYearId?: number;
  isBorang?: boolean;
  hasThread?: boolean;
  hasFile?: boolean;
  dateFrom?: string;
  dateTo?: string;
  missingFile?: boolean;
  myTurn?: boolean;
  trashed?: boolean;
}

export function useIncomingLettersQuery(params: IncomingListFilter) {
  return useQuery({
    queryKey: letterQueryKeys.incomingList({ ...params }),
    queryFn: async () => {
      const res = await apiClient.api.v1['incoming-letters'].$get({
        query: {
          page: String(params.page),
          limit: String(params.limit ?? 20),
          ...(params.q ? { q: params.q } : {}),
          ...(params.status ? { status: params.status } : {}),
          ...(params.priority ? { priority: params.priority } : {}),
          ...(params.unitId ? { unitId: String(params.unitId) } : {}),
          ...(params.academicYearId ? { academicYearId: String(params.academicYearId) } : {}),
          ...(params.isBorang !== undefined
            ? { isBorang: params.isBorang ? ('true' as const) : ('false' as const) }
            : {}),
          ...(params.hasThread !== undefined
            ? { hasThread: params.hasThread ? ('true' as const) : ('false' as const) }
            : {}),
          ...(params.hasFile !== undefined
            ? { hasFile: params.hasFile ? ('true' as const) : ('false' as const) }
            : {}),
          ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
          ...(params.dateTo ? { dateTo: params.dateTo } : {}),
          ...(params.missingFile ? { missingFile: 'true' as const } : {}),
          ...(params.myTurn ? { myTurn: 'true' as const } : {}),
          ...(params.trashed ? { trashed: 'true' as const } : {}),
        },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat daftar surat masuk'));
      return res.json();
    },
  });
}

export function useIncomingDetailQuery(id: number) {
  return useQuery({
    queryKey: letterQueryKeys.incomingDetail(id),
    queryFn: async () => {
      const res = await apiClient.api.v1['incoming-letters'][':id'].$get({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat detail surat masuk'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useRecipientCandidatesQuery(enabled = true) {
  return useQuery({
    queryKey: letterQueryKeys.recipientCandidates,
    enabled,
    queryFn: async () => {
      const res = await apiClient.api.v1['incoming-letters']['recipient-candidates'].$get();
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat kandidat disposisi'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useCreateIncomingMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const res = await fetch(`${API_BASE_URL}/api/v1/incoming-letters`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal meregistrasi surat masuk'));
      return res.json() as Promise<{ success: true; data: { id: number; agendaNumber: string } }>;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.incomingAll });
    },
  });
}

export function useMarkIncomingReadMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (dispositionNote: string | null) => {
      const res = await apiClient.api.v1['incoming-letters'][':id']['mark-read'].$post({
        param: { id: String(id) },
        json: { dispositionNote },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menandai disposisi dibaca'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.incomingAll });
    },
  });
}

export function useUploadIncomingScanMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`${API_BASE_URL}/api/v1/incoming-letters/${id}/upload-scan`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mengunggah scan PDF surat masuk'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.incomingAll });
    },
  });
}

export function useUpdateIncomingMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateIncomingLetterInput) => {
      const res = await apiClient.api.v1['incoming-letters'][':id'].$patch({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memperbarui surat masuk'));
      const body = await res.json();
      return body.data;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.incomingAll });
    },
  });
}

export function useDeleteIncomingMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1['incoming-letters'][':id'].$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menghapus surat masuk'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.incomingAll });
    },
  });
}

export function useRestoreIncomingMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1['incoming-letters'][':id'].restore.$post({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memulihkan surat masuk'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.incomingAll });
    },
  });
}

export function useForceDeleteIncomingMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1['incoming-letters'][':id'].force.$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menghapus permanen surat masuk'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.incomingAll });
    },
  });
}

export interface OutgoingListFilter {
  page: number;
  limit?: number;
  q?: string;
  status?: OutgoingLetterStatus;
  unitId?: number;
  academicYearId?: number;
  isBorang?: boolean;
  hasThread?: boolean;
  hasFile?: boolean;
  requiresWetSignature?: boolean;
  dateFrom?: string;
  dateTo?: string;
  missingFile?: boolean;
  trashed?: boolean;
}

export function useOutgoingLettersQuery(params: OutgoingListFilter) {
  return useQuery({
    queryKey: letterQueryKeys.outgoingList({ ...params }),
    queryFn: async () => {
      const res = await apiClient.api.v1['outgoing-letters'].$get({
        query: {
          page: String(params.page),
          limit: String(params.limit ?? 20),
          ...(params.q ? { q: params.q } : {}),
          ...(params.status ? { status: params.status } : {}),
          ...(params.unitId ? { unitId: String(params.unitId) } : {}),
          ...(params.academicYearId ? { academicYearId: String(params.academicYearId) } : {}),
          ...(params.isBorang !== undefined
            ? { isBorang: params.isBorang ? ('true' as const) : ('false' as const) }
            : {}),
          ...(params.hasThread !== undefined
            ? { hasThread: params.hasThread ? ('true' as const) : ('false' as const) }
            : {}),
          ...(params.hasFile !== undefined
            ? { hasFile: params.hasFile ? ('true' as const) : ('false' as const) }
            : {}),
          ...(params.requiresWetSignature !== undefined
            ? {
                requiresWetSignature: params.requiresWetSignature
                  ? ('true' as const)
                  : ('false' as const),
              }
            : {}),
          ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
          ...(params.dateTo ? { dateTo: params.dateTo } : {}),
          ...(params.missingFile ? { missingFile: 'true' as const } : {}),
          ...(params.trashed ? { trashed: 'true' as const } : {}),
        },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat daftar surat keluar'));
      return res.json();
    },
  });
}

export function useOutgoingDetailQuery(id: number) {
  return useQuery({
    queryKey: letterQueryKeys.outgoingDetail(id),
    queryFn: async () => {
      const res = await apiClient.api.v1['outgoing-letters'][':id'].$get({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat detail surat keluar'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function usePreviewOutgoingNumberQuery(unitId: number | undefined, letterDate?: string) {
  return useQuery({
    queryKey: letterQueryKeys.previewNumber(unitId, letterDate),
    enabled: Boolean(unitId && unitId > 0),
    queryFn: async () => {
      const res = await apiClient.api.v1['outgoing-letters']['preview-number'].$get({
        query: {
          unitId: String(unitId),
          ...(letterDate ? { letterDate } : {}),
        },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat preview nomor surat'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useCreateOutgoingMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const res = await fetch(`${API_BASE_URL}/api/v1/outgoing-letters`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mengajukan surat keluar'));
      return res.json() as Promise<{ success: true; data: { id: number } }>;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.outgoingAll });
    },
  });
}

export function useQuickTakeNumberMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: QuickTakeNumberInput) => {
      const res = await apiClient.api.v1['outgoing-letters']['quick-take-number'].$post({
        json: input,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mengambil nomor surat fisik'));
      const body = await res.json();
      return body.data;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.outgoingAll });
    },
  });
}

export function useReviewOutgoingMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ReviewOutgoingLetterInput) => {
      const res = await apiClient.api.v1['outgoing-letters'][':id'].review.$post({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memproses review surat keluar'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.outgoingAll });
    },
  });
}

export function useResubmitOutgoingMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const res = await fetch(`${API_BASE_URL}/api/v1/outgoing-letters/${id}/resubmit`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mengajukan ulang surat keluar'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.outgoingAll });
    },
  });
}

export function useUploadOutgoingFinalScanMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`${API_BASE_URL}/api/v1/outgoing-letters/${id}/final-scan`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mengunggah scan final TTD basah'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.outgoingAll });
    },
  });
}

export function useUpdateOutgoingMutation(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateOutgoingLetterInput) => {
      const res = await apiClient.api.v1['outgoing-letters'][':id'].$patch({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memperbarui surat keluar'));
      const body = await res.json();
      return body.data;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.outgoingAll });
    },
  });
}

export function useDeleteOutgoingMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1['outgoing-letters'][':id'].$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menghapus surat keluar'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.outgoingAll });
    },
  });
}

export function useRestoreOutgoingMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1['outgoing-letters'][':id'].restore.$post({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memulihkan surat keluar'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.outgoingAll });
    },
  });
}

export function useForceDeleteOutgoingMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1['outgoing-letters'][':id'].force.$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menghapus permanen surat keluar'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: letterQueryKeys.outgoingAll });
    },
  });
}

export function useCorrespondenceSearchQuery(
  q: string,
  exclude?: { type: CorrespondenceLetterType; id: number },
) {
  const trimmed = q.trim();
  return useQuery({
    queryKey: [...letterQueryKeys.correspondenceSearch(trimmed), exclude?.type, exclude?.id],
    enabled: trimmed.length >= 3,
    queryFn: async () => {
      const res = await apiClient.api.v1.correspondence.search.$get({
        query: {
          q: trimmed,
          ...(exclude ? { excludeType: exclude.type, excludeId: String(exclude.id) } : {}),
        },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mencari surat korespondensi'));
      const body = await res.json();
      return body.data;
    },
  });
}
