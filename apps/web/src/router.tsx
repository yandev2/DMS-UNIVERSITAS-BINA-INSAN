import { dehydrate, hydrate, type DehydratedState } from '@tanstack/react-query';
import { createRouter } from '@tanstack/react-router';
import {
  RouteErrorFallback,
  RouteNotFoundFallback,
  RoutePendingFallback,
} from './components/shared/route-boundaries';
import { createQueryClient } from './lib/query-client';
import { routeTree } from './routeTree.gen';

interface RouterDehydratedPayload {
  queryClientJson: string;
}

export function getRouter() {
  const queryClient = createQueryClient();

  return createRouter({
    routeTree,
    context: { queryClient },
    dehydrate: (): RouterDehydratedPayload => ({
      queryClientJson: JSON.stringify(dehydrate(queryClient)),
    }),
    hydrate: (dehydrated: RouterDehydratedPayload) => {
      if (dehydrated?.queryClientJson) {
        hydrate(queryClient, JSON.parse(dehydrated.queryClientJson) as DehydratedState);
      }
    },
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 30_000,
    defaultErrorComponent: RouteErrorFallback,
    defaultPendingComponent: RoutePendingFallback,
    defaultNotFoundComponent: RouteNotFoundFallback,
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
