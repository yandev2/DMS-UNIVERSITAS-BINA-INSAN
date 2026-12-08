import { hc } from 'hono/client';
import type { AppType } from '@dms/api/app-type';
import { resolveApiClientBaseUrl } from './env';

export const apiClient = hc<AppType>(resolveApiClientBaseUrl(), {
  init: {
    credentials: 'include',
  },
});
