import { useEffect, type ReactNode } from 'react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from '@tanstack/react-router';
import {
  RouteErrorFallback,
  RouteNotFoundFallback,
  RoutePendingFallback,
} from '@/components/shared/route-boundaries';
import {
  publicLandingQueryOptions,
  resolveApiMediaUrl,
  usePublicLandingQuery,
} from '@/features/posts/api';
import { buildNoIndexRobotsMeta } from '@/lib/seo';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import appCss from '@/styles/app.css?url';

export interface RouterAppContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterAppContext>()({
  loader: async ({ context }) => {
    const landing = await context.queryClient
      .ensureQueryData(publicLandingQueryOptions())
      .catch(() => undefined);
    return { landing };
  },
  head: ({ loaderData }) => {
    const settings = loaderData?.landing?.settings;
    const faviconUrl = resolveApiMediaUrl(settings?.faviconUrl);
    const systemName = settings?.systemName?.trim() || 'DMS UNIVBI';
    const systemTagline = settings?.systemTagline?.trim();
    const defaultTitle = systemTagline ? `${systemName} — ${systemTagline}` : systemName;
    return {
      meta: [
        { charSet: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'color-scheme', content: 'light dark' },
        { title: defaultTitle },
        ...buildNoIndexRobotsMeta(),
      ],
      links: [
        { rel: 'stylesheet', href: appCss },
        ...(faviconUrl ? [{ rel: 'icon', href: faviconUrl }] : []),
      ],
    };
  },
  errorComponent: RouteErrorFallback,
  pendingComponent: RoutePendingFallback,
  notFoundComponent: RouteNotFoundFallback,
  component: RootComponent,
});

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <RootDocument>
      <QueryClientProvider client={queryClient}>
        <GlobalFaviconSync />
        <Outlet />
      </QueryClientProvider>
    </RootDocument>
  );
}

function GlobalFaviconSync() {
  const landingQuery = usePublicLandingQuery();
  const faviconUrl = resolveApiMediaUrl(landingQuery.data?.settings?.faviconUrl);

  useEffect(() => {
    if (!faviconUrl) return;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = faviconUrl;
  }, [faviconUrl]);

  return null;
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
