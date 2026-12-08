import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateAcademicYearInput,
  CreateAccreditationCriterionInput,
  CreateDocumentCategoryInput,
  CreateRoleInput,
  CreateUnitInput,
  CreateUserInput,
  UpdateAcademicYearInput,
  UpdateAccreditationCriterionInput,
  UpdateDocumentCategoryInput,
  UpdateRoleInput,
  UpdateUnitInput,
  UpdateUserInput,
} from '@dms/shared';
import { apiClient } from '@/lib/api-client';

export const masterQueryKeys = {
  units: (q?: string) => ['master', 'units', q ?? ''] as const,
  users: (params: Record<string, string | number | boolean | undefined>) =>
    ['master', 'users', params] as const,
  roles: () => ['master', 'roles'] as const,
  academicYears: () => ['master', 'academic-years'] as const,
  categories: () => ['master', 'document-categories'] as const,
  criteria: (instrument?: string) =>
    ['master', 'accreditation-criteria', instrument ?? ''] as const,
};

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message || fallback;
  } catch {
    return fallback;
  }
}

// ======================== UNITS ========================
export function useUnitsQuery(q?: string) {
  return useQuery({
    queryKey: masterQueryKeys.units(q),
    queryFn: async () => {
      const res = await apiClient.api.v1.units.$get({
        query: { all: 'true', ...(q ? { q } : {}) },
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal memuat data unit'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useCreateUnitMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateUnitInput) => {
      const res = await apiClient.api.v1.units.$post({ json: input });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal membuat unit'));
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['master', 'units'] }),
        qc.invalidateQueries({ queryKey: ['public', 'cms', 'landing'] }),
        qc.invalidateQueries({ queryKey: ['borang'] }),
      ]);
    },
  });
}

export function useUpdateUnitMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: UpdateUnitInput }) => {
      const res = await apiClient.api.v1.units[':id'].$patch({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal memperbarui unit'));
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['master', 'units'] }),
        qc.invalidateQueries({ queryKey: ['public', 'cms', 'landing'] }),
        qc.invalidateQueries({ queryKey: ['borang'] }),
      ]);
    },
  });
}

export function useDeleteUnitMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1.units[':id'].$delete({ param: { id: String(id) } });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal menghapus unit'));
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['master', 'units'] }),
        qc.invalidateQueries({ queryKey: ['public', 'cms', 'landing'] }),
        qc.invalidateQueries({ queryKey: ['borang'] }),
      ]);
    },
  });
}

// ======================== USERS ========================
export interface UsersFilterParams {
  page: number;
  q?: string;
  unitId?: number;
  roleId?: number;
  isActive?: boolean;
}

export function useUsersQuery(params: UsersFilterParams) {
  return useQuery({
    queryKey: masterQueryKeys.users({ ...params }),
    queryFn: async () => {
      const res = await apiClient.api.v1.users.$get({
        query: {
          page: String(params.page),
          limit: '20',
          ...(params.q ? { q: params.q } : {}),
          ...(params.unitId ? { unitId: String(params.unitId) } : {}),
          ...(params.roleId ? { roleId: String(params.roleId) } : {}),
          ...(params.isActive !== undefined
            ? { isActive: params.isActive ? 'true' : 'false' }
            : {}),
        },
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal memuat data pegawai'));
      return res.json();
    },
  });
}

export function useCreateUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateUserInput) => {
      const res = await apiClient.api.v1.users.$post({ json: input });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal membuat akun pegawai'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'users'] });
      await qc.invalidateQueries({ queryKey: ['master', 'roles'] });
    },
  });
}

export function useUpdateUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: UpdateUserInput }) => {
      const res = await apiClient.api.v1.users[':id'].$patch({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal memperbarui akun pegawai'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'users'] });
      await qc.invalidateQueries({ queryKey: ['master', 'roles'] });
    },
  });
}

export function useDeleteUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1.users[':id'].$delete({ param: { id: String(id) } });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal menghapus akun pegawai'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'users'] });
      await qc.invalidateQueries({ queryKey: ['master', 'roles'] });
    },
  });
}

// ======================== ROLES ========================
export function useRolesQuery() {
  return useQuery({
    queryKey: masterQueryKeys.roles(),
    queryFn: async () => {
      const res = await apiClient.api.v1.roles.$get();
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal memuat data role'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useCreateRoleMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateRoleInput) => {
      const res = await apiClient.api.v1.roles.$post({ json: input });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal membuat role baru'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'roles'] });
    },
  });
}

export function useUpdateRoleMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: UpdateRoleInput }) => {
      const res = await apiClient.api.v1.roles[':id'].$patch({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal memperbarui role'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'roles'] });
    },
  });
}

export function useDeleteRoleMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1.roles[':id'].$delete({ param: { id: String(id) } });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal menghapus role'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'roles'] });
    },
  });
}

// ======================== DOCUMENT CATEGORIES ========================
export function useDocumentCategoriesQuery() {
  return useQuery({
    queryKey: masterQueryKeys.categories(),
    queryFn: async () => {
      const res = await apiClient.api.v1['document-categories'].$get();
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal memuat kategori dokumen'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useCreateDocumentCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateDocumentCategoryInput) => {
      const res = await apiClient.api.v1['document-categories'].$post({ json: input });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal membuat kategori dokumen'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'document-categories'] });
    },
  });
}

export function useUpdateDocumentCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: UpdateDocumentCategoryInput }) => {
      const res = await apiClient.api.v1['document-categories'][':id'].$patch({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal memperbarui kategori dokumen'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'document-categories'] });
    },
  });
}

export function useDeleteDocumentCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1['document-categories'][':id'].$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal menghapus kategori dokumen'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'document-categories'] });
    },
  });
}

// ======================== ACADEMIC YEARS ========================
export function useAcademicYearsQuery() {
  return useQuery({
    queryKey: masterQueryKeys.academicYears(),
    queryFn: async () => {
      const res = await apiClient.api.v1['academic-years'].$get();
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal memuat tahun akademik'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useCreateAcademicYearMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateAcademicYearInput) => {
      const res = await apiClient.api.v1['academic-years'].$post({ json: input });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal menambah tahun akademik'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'academic-years'] });
    },
  });
}

export function useUpdateAcademicYearMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: UpdateAcademicYearInput }) => {
      const res = await apiClient.api.v1['academic-years'][':id'].$patch({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal memperbarui tahun akademik'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'academic-years'] });
    },
  });
}

export function useDeleteAcademicYearMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1['academic-years'][':id'].$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal menghapus tahun akademik'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'academic-years'] });
    },
  });
}

// ======================== ACCREDITATION CRITERIA ========================
export function useAccreditationCriteriaQuery(instrument?: string) {
  return useQuery({
    queryKey: masterQueryKeys.criteria(instrument),
    queryFn: async () => {
      const res = await apiClient.api.v1['accreditation-criteria'].$get({
        query: instrument ? { instrument } : {},
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal memuat kriteria akreditasi'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useCreateCriterionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateAccreditationCriterionInput) => {
      const res = await apiClient.api.v1['accreditation-criteria'].$post({ json: input });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal menambah kriteria akreditasi'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'accreditation-criteria'] });
    },
  });
}

export function useUpdateCriterionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: UpdateAccreditationCriterionInput }) => {
      const res = await apiClient.api.v1['accreditation-criteria'][':id'].$patch({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok)
        throw new Error(await readApiError(res, 'Gagal memperbarui kriteria akreditasi'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'accreditation-criteria'] });
    },
  });
}

export function useDeleteCriterionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1['accreditation-criteria'][':id'].$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readApiError(res, 'Gagal menghapus kriteria akreditasi'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['master', 'accreditation-criteria'] });
    },
  });
}
