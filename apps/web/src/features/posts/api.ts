import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreatePostCategoryInput,
  CreatePostInput,
  ModeratePostInput,
  PostPeriod,
  PostStatus,
  UpdateLandingPageSettingsInput,
  UpdatePostCategoryInput,
  UpdatePostInput,
} from '@dms/shared';
import { apiClient } from '@/lib/api-client';
import { API_BASE_URL } from '@/lib/env';

export const postCmsQueryKeys = {
  categories: ['posts', 'categories'] as const,
  adminAll: ['posts', 'admin'] as const,
  adminList: (params: Record<string, string | number | boolean | undefined>) =>
    ['posts', 'admin', 'list', params] as const,
  adminDetail: (id: number) => ['posts', 'admin', 'detail', id] as const,
  cmsSettings: ['cms', 'landing-page'] as const,
  publicLanding: ['public', 'cms', 'landing'] as const,
  publicDocs: (params: Record<string, string | number | undefined>) =>
    ['public', 'cms', 'documents', params] as const,
  publicPosts: (params: Record<string, string | number | undefined>) =>
    ['public', 'posts', params] as const,
  publicPostDetail: (slug: string) => ['public', 'posts', 'detail', slug] as const,
};

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message || fallback;
  } catch {
    return fallback;
  }
}

export function resolveApiMediaUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) return pathOrUrl;
  return `${API_BASE_URL}${pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`}`;
}

export function getPublicPostZipUrl(slug: string): string {
  return `${API_BASE_URL}/api/v1/public/posts/${encodeURIComponent(slug)}/photos.zip`;
}

// ======================== POST CATEGORIES ========================
export function usePostCategoriesQuery() {
  return useQuery({
    queryKey: postCmsQueryKeys.categories,
    queryFn: async () => {
      const res = await apiClient.api.v1['post-categories'].$get();
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat kategori berita'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useCreatePostCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreatePostCategoryInput) => {
      const res = await apiClient.api.v1['post-categories'].$post({ json: input });
      if (!res.ok) throw new Error(await readError(res, 'Gagal membuat kategori berita'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: postCmsQueryKeys.categories });
    },
  });
}

export function useUpdatePostCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: UpdatePostCategoryInput }) => {
      const res = await apiClient.api.v1['post-categories'][':id'].$patch({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memperbarui kategori berita'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: postCmsQueryKeys.categories });
      await qc.invalidateQueries({ queryKey: postCmsQueryKeys.adminAll });
    },
  });
}

export function useDeletePostCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1['post-categories'][':id'].$delete({
        param: { id: String(id) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menghapus kategori berita'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: postCmsQueryKeys.categories });
    },
  });
}

// ======================== ADMIN POSTS ========================
export function useAdminPostsQuery(params: {
  page: number;
  q?: string;
  status?: PostStatus;
  period?: PostPeriod;
  unitId?: number;
  postCategoryId?: number;
  isBorang?: boolean;
}) {
  return useQuery({
    queryKey: postCmsQueryKeys.adminList({ ...params }),
    queryFn: async () => {
      const res = await apiClient.api.v1.posts.$get({
        query: {
          page: String(params.page),
          limit: '20',
          ...(params.q ? { q: params.q } : {}),
          ...(params.status ? { status: params.status } : {}),
          ...(params.period ? { period: params.period } : {}),
          ...(params.unitId ? { unitId: String(params.unitId) } : {}),
          ...(params.postCategoryId ? { postCategoryId: String(params.postCategoryId) } : {}),
          ...(params.isBorang !== undefined
            ? { isBorang: params.isBorang ? 'true' : 'false' }
            : {}),
        },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat daftar berita'));
      return res.json();
    },
  });
}

export function useAdminPostDetailQuery(id: number | null) {
  return useQuery({
    queryKey: postCmsQueryKeys.adminDetail(id ?? 0),
    enabled: Boolean(id && id > 0),
    queryFn: async () => {
      const res = await apiClient.api.v1.posts[':id'].$get({ param: { id: String(id) } });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat detail berita'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useCreatePostMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreatePostInput) => {
      const res = await apiClient.api.v1.posts.$post({ json: input });
      if (!res.ok) throw new Error(await readError(res, 'Gagal membuat berita'));
      const body = await res.json();
      return body.data;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.adminAll }),
        qc.invalidateQueries({ queryKey: ['public', 'posts'] }),
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.publicLanding }),
      ]);
    },
  });
}

export function useUpdatePostMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: UpdatePostInput }) => {
      const res = await apiClient.api.v1.posts[':id'].$patch({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memperbarui berita'));
      const body = await res.json();
      return body.data;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.adminAll }),
        qc.invalidateQueries({ queryKey: ['public', 'posts'] }),
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.publicLanding }),
      ]);
    },
  });
}

export function useModeratePostMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: ModeratePostInput }) => {
      const res = await apiClient.api.v1.posts[':id'].moderate.$post({
        param: { id: String(id) },
        json: input,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memoderasi berita'));
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.adminAll }),
        qc.invalidateQueries({ queryKey: ['public', 'posts'] }),
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.publicLanding }),
      ]);
    },
  });
}

export function useDeletePostMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1.posts[':id'].$delete({ param: { id: String(id) } });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menghapus berita'));
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.adminAll }),
        qc.invalidateQueries({ queryKey: ['public', 'posts'] }),
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.publicLanding }),
      ]);
    },
  });
}

export function useUploadPostPhotoMutation(postId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      file,
      caption,
      isCover,
    }: {
      file: File;
      caption?: string;
      isCover?: boolean;
    }) => {
      const fd = new FormData();
      fd.append('file', file);
      if (caption?.trim()) fd.append('caption', caption.trim());
      if (isCover) fd.append('isCover', 'true');
      const res = await fetch(`${API_BASE_URL}/api/v1/posts/${postId}/photos`, {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mengunggah foto'));
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.adminAll }),
        qc.invalidateQueries({ queryKey: ['public', 'posts'] }),
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.publicLanding }),
      ]);
    },
  });
}

export function useUpdatePostPhotoMutation(postId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      photoId,
      caption,
      isCover,
    }: {
      photoId: number;
      caption?: string | null;
      isCover?: boolean;
    }) => {
      const res = await apiClient.api.v1.posts[':id'].photos[':photoId'].$patch({
        param: { id: String(postId), photoId: String(photoId) },
        json: {
          ...(caption !== undefined ? { caption } : {}),
          ...(isCover !== undefined ? { isCover } : {}),
        },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memperbarui metadata foto'));
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.adminAll }),
        qc.invalidateQueries({ queryKey: ['public', 'posts'] }),
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.publicLanding }),
      ]);
    },
  });
}

export function useDeletePostPhotoMutation(postId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (photoId: number) => {
      const res = await apiClient.api.v1.posts[':id'].photos[':photoId'].$delete({
        param: { id: String(postId), photoId: String(photoId) },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menghapus foto'));
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.adminAll }),
        qc.invalidateQueries({ queryKey: ['public', 'posts'] }),
        qc.invalidateQueries({ queryKey: postCmsQueryKeys.publicLanding }),
      ]);
    },
  });
}

// ======================== CMS LANDING PAGE ========================
export function useLandingSettingsQuery() {
  return useQuery({
    queryKey: postCmsQueryKeys.cmsSettings,
    queryFn: async () => {
      const res = await apiClient.api.v1.cms['landing-page'].$get();
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat pengaturan CMS beranda'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function useUpdateLandingSettingsMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateLandingPageSettingsInput) => {
      const res = await apiClient.api.v1.cms['landing-page'].$patch({ json: input });
      if (!res.ok) throw new Error(await readError(res, 'Gagal menyimpan pengaturan CMS beranda'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: postCmsQueryKeys.cmsSettings });
      await qc.invalidateQueries({ queryKey: postCmsQueryKeys.publicLanding });
    },
  });
}

export function useUploadLandingAssetMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ field, file }: { field: 'logo' | 'favicon' | 'banner'; file: File }) => {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${API_BASE_URL}/api/v1/cms/landing-page/asset/${field}`, {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mengunggah aset CMS'));
      return res.json();
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: postCmsQueryKeys.cmsSettings });
      await qc.invalidateQueries({ queryKey: postCmsQueryKeys.publicLanding });
    },
  });
}

// ======================== PUBLIC LANDING & NEWS ========================
export function publicLandingQueryOptions() {
  return queryOptions({
    queryKey: postCmsQueryKeys.publicLanding,
    staleTime: 5 * 60 * 1000, // 5 menit — mencegah refetch berulang dari GlobalFaviconSync/PublicShell
    queryFn: async () => {
      const res = await apiClient.api.v1.public.cms.landing.$get();
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat beranda publik'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function usePublicLandingQuery() {
  return useQuery(publicLandingQueryOptions());
}

export function usePublicDocumentsSearchQuery(params: {
  page: number;
  limit?: number;
  q?: string;
  unitId?: number;
  categoryId?: number;
  academicYearId?: number;
}) {
  return useQuery({
    queryKey: postCmsQueryKeys.publicDocs({ ...params }),
    queryFn: async () => {
      const res = await apiClient.api.v1.public.cms.documents.$get({
        query: {
          page: String(params.page),
          limit: String(params.limit ?? 10),
          ...(params.q ? { q: params.q } : {}),
          ...(params.unitId ? { unitId: String(params.unitId) } : {}),
          ...(params.categoryId ? { categoryId: String(params.categoryId) } : {}),
          ...(params.academicYearId ? { academicYearId: String(params.academicYearId) } : {}),
        },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal mencari dokumen publik'));
      return res.json();
    },
  });
}

export function publicPostsQueryOptions(params: {
  page: number;
  q?: string;
  categorySlug?: string;
  period?: PostPeriod;
}) {
  const normalizedKeyParams = {
    page: params.page,
    q: params.q ?? '',
    categorySlug: params.categorySlug ?? '',
    period: params.period ?? '',
  };

  return queryOptions({
    queryKey: postCmsQueryKeys.publicPosts(normalizedKeyParams),
    staleTime: 60_000,
    queryFn: async () => {
      const res = await apiClient.api.v1.public.posts.$get({
        query: {
          page: String(params.page),
          limit: '12',
          ...(params.q ? { q: params.q } : {}),
          ...(params.categorySlug ? { categorySlug: params.categorySlug } : {}),
          ...(params.period ? { period: params.period } : {}),
        },
      });
      if (!res.ok) throw new Error(await readError(res, 'Gagal memuat portal berita'));
      const body = await res.json();
      return body.data;
    },
  });
}

export function usePublicPostsQuery(params: {
  page: number;
  q?: string;
  categorySlug?: string;
  period?: PostPeriod;
}) {
  return useQuery(publicPostsQueryOptions(params));
}

export class PublicPostNotFoundError extends Error {
  constructor(message = 'Berita tidak ditemukan') {
    super(message);
    this.name = 'PublicPostNotFoundError';
  }
}

export function publicPostDetailQueryOptions(slug: string) {
  return queryOptions({
    queryKey: postCmsQueryKeys.publicPostDetail(slug),
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await apiClient.api.v1.public.posts[':slug'].$get({ param: { slug } });
      if (!res.ok) {
        const message = await readError(res, 'Berita tidak ditemukan');
        if (res.status === 404) {
          throw new PublicPostNotFoundError(message);
        }
        throw new Error(message);
      }
      const body = await res.json();
      return body.data;
    },
  });
}

export function usePublicPostDetailQuery(slug: string) {
  return useQuery(publicPostDetailQueryOptions(slug));
}
