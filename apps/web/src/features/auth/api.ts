import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ChangePasswordInput,
  CreateShortcutInput,
  LoginInput,
  UpdateProfileInput,
} from '@dms/shared';
import { apiClient } from '@/lib/api-client';

export const authQueryKeys = {
  all: ['auth'] as const,
  me: () => [...authQueryKeys.all, 'me'] as const,
};

export class AuthApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    options: { status: number; code?: string; retryAfterSeconds?: number },
  ) {
    super(message);
    this.name = 'AuthApiError';
    this.status = options.status;
    this.code = options.code;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

async function parseApiError(res: Response, fallback: string): Promise<AuthApiError> {
  let message = fallback;
  let code: string | undefined;
  let retryAfterSeconds: number | undefined;

  const headerRetry = Number(res.headers.get('Retry-After'));
  if (Number.isFinite(headerRetry) && headerRetry > 0) {
    retryAfterSeconds = Math.ceil(headerRetry);
  }

  try {
    const body = (await res.json()) as {
      error?: {
        code?: string;
        message?: string;
        details?: { retryAfterSeconds?: number };
      };
    };
    if (body.error?.message) message = body.error.message;
    if (body.error?.code) code = body.error.code;
    const detailRetry = body.error?.details?.retryAfterSeconds;
    if (typeof detailRetry === 'number' && Number.isFinite(detailRetry) && detailRetry > 0) {
      retryAfterSeconds = Math.ceil(detailRetry);
    }
  } catch {
    // Biarkan fallback message
  }

  return new AuthApiError(message, {
    status: res.status,
    code,
    retryAfterSeconds,
  });
}

async function fetchCurrentUser() {
  const res = await apiClient.api.v1.auth.me.$get();
  if (res.status === 401) {
    return null;
  }
  if (!res.ok) {
    throw await parseApiError(res, 'Gagal memuat sesi pengguna');
  }
  const body = await res.json();
  return body.data;
}

export function useCurrentUserQuery() {
  return useQuery({
    queryKey: authQueryKeys.me(),
    queryFn: fetchCurrentUser,
    retry: false,
  });
}

export function useLoginMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: LoginInput) => {
      const res = await apiClient.api.v1.auth.login.$post({ json: input });
      if (!res.ok) {
        throw await parseApiError(res, 'Gagal masuk ke sistem');
      }
      return res.json();
    },
    onSuccess: async () => {
      // Hapus cache sesi null lama dan muat profil aktif SEBELUM navigasi ke /admin
      // sehingga AdminShell tidak langsung menendang pengguna kembali ke /login.
      queryClient.removeQueries({ queryKey: authQueryKeys.all });
      await queryClient.fetchQuery({
        queryKey: authQueryKeys.me(),
        queryFn: fetchCurrentUser,
      });
    },
  });
}

export function useLogoutMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await apiClient.api.v1.auth.logout.$post();
      if (!res.ok) {
        throw await parseApiError(res, 'Gagal keluar dari sistem');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.setQueryData(authQueryKeys.me(), null);
      queryClient.clear();
    },
  });
}

export function useUpdateProfileMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateProfileInput) => {
      const res = await apiClient.api.v1.auth.profile.$patch({ json: input });
      if (!res.ok) {
        throw await parseApiError(res, 'Gagal memperbarui profil');
      }
      return res.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authQueryKeys.me() });
    },
  });
}

export function useChangePasswordMutation() {
  return useMutation({
    mutationFn: async (input: ChangePasswordInput) => {
      const res = await apiClient.api.v1.auth['change-password'].$post({ json: input });
      if (!res.ok) {
        throw await parseApiError(res, 'Gagal mengubah kata sandi');
      }
      return res.json();
    },
  });
}

export function useCreateShortcutMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateShortcutInput) => {
      const res = await apiClient.api.v1.auth.shortcuts.$post({ json: input });
      if (!res.ok) {
        throw await parseApiError(res, 'Gagal menambah pintasan');
      }
      return res.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authQueryKeys.me() });
    },
  });
}

export function useDeleteShortcutMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.api.v1.auth.shortcuts[':id'].$delete({
        param: { id: String(id) },
      });
      if (!res.ok) {
        throw await parseApiError(res, 'Gagal menghapus pintasan');
      }
      return res.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authQueryKeys.me() });
    },
  });
}
