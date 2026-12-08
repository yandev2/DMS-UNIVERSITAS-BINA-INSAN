import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export const dashboardQueryKeys = {
  all: ['dashboard'] as const,
  health: () => [...dashboardQueryKeys.all, 'health'] as const,
};

export function useApiHealthQuery() {
  return useQuery({
    queryKey: dashboardQueryKeys.health(),
    queryFn: async () => {
      const response = await apiClient.api.v1.health.$get();
      if (!response.ok) {
        throw new Error(`API health gagal dengan status ${response.status}`);
      }
      return response.json();
    },
  });
}
