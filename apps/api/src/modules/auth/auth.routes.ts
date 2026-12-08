import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, setCookie } from 'hono/cookie';
import { zValidator } from '@hono/zod-validator';
import {
  changePasswordSchema,
  createShortcutSchema,
  loginSchema,
  reorderShortcutsSchema,
  updateProfileSchema,
  updateShortcutSchema,
} from '@dms/shared';
import { getClientMeta, requireAuth, type AppVariables } from '../../core/auth/middleware.js';
import { SESSION_COOKIE_NAME, SESSION_TTL_MS } from '../../core/auth/session.js';
import { env } from '../../core/env.js';
import { BadRequestError } from '../../core/errors/app-error.js';
import { fail, ok } from '../../core/http/response.js';
import {
  changePasswordRateLimiter,
  loginIpBurstLimiter,
  loginIpSustainedLimiter,
  noStoreAuthHeaders,
  requireTrustedOrigin,
} from '../../core/security/rate-limiter.js';
import * as authService from './auth.service.js';

const AUTH_BODY_LIMIT_BYTES = 16 * 1024; // 16 KB (mencegah payload memory DDoS pada auth)

function setSessionCookie(c: Context, token: string, expiresAt: Date): void {
  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: env.COOKIE_SECURE,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
    expires: expiresAt,
  });
}

function clearSessionCookie(c: Context): void {
  deleteCookie(c, SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: env.COOKIE_SECURE,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
    path: '/',
  });
}

export const authRoutes = new Hono<{ Variables: AppVariables }>()
  .use('*', noStoreAuthHeaders)
  .use('*', requireTrustedOrigin)
  .use(
    '*',
    bodyLimit({
      maxSize: AUTH_BODY_LIMIT_BYTES,
      onError: (c) =>
        c.json(fail('PAYLOAD_TOO_LARGE', 'Ukuran permintaan melebihi batas keamanan.'), 413),
    }),
  )
  .post(
    '/login',
    loginIpBurstLimiter,
    loginIpSustainedLimiter,
    zValidator('json', loginSchema),
    async (c) => {
      const input = c.req.valid('json');
      const result = await authService.loginWithDualIdentifier(input, getClientMeta(c));

      setSessionCookie(c, result.token, result.expiresAt);
      return c.json(ok({ user: result.user }));
    },
  )
  .post('/logout', requireAuth, async (c) => {
    await authService.logoutSession(c.get('sessionToken'), c.get('authUser'), getClientMeta(c));
    clearSessionCookie(c);
    return c.json(ok({ loggedOut: true }));
  })
  .get('/me', requireAuth, async (c) => {
    const profile = await authService.getUserProfileWithShortcuts(c.get('authUser'));
    return c.json(ok(profile));
  })
  .patch('/profile', requireAuth, zValidator('json', updateProfileSchema), async (c) => {
    const updated = await authService.updateOwnProfile(
      c.get('authUser'),
      c.req.valid('json'),
      getClientMeta(c),
    );
    return c.json(ok(updated));
  })
  .post(
    '/change-password',
    requireAuth,
    changePasswordRateLimiter,
    zValidator('json', changePasswordSchema),
    async (c) => {
      const freshSession = await authService.changeOwnPassword(
        c.get('authUser'),
        c.req.valid('json'),
        getClientMeta(c),
      );
      setSessionCookie(c, freshSession.token, freshSession.expiresAt);
      return c.json(ok({ changed: true }));
    },
  )
  .get('/shortcuts', requireAuth, async (c) => {
    const shortcuts = await authService.listUserShortcuts(c.get('authUser').id);
    return c.json(ok(shortcuts));
  })
  .post('/shortcuts', requireAuth, zValidator('json', createShortcutSchema), async (c) => {
    const created = await authService.createUserShortcut(c.get('authUser').id, c.req.valid('json'));
    return c.json(ok(created), 201);
  })
  .put('/shortcuts/reorder', requireAuth, zValidator('json', reorderShortcutsSchema), async (c) => {
    const updated = await authService.reorderUserShortcuts(
      c.get('authUser').id,
      c.req.valid('json'),
    );
    return c.json(ok(updated));
  })
  .patch('/shortcuts/:id', requireAuth, zValidator('json', updateShortcutSchema), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('ID pintasan tidak valid');
    const updated = await authService.updateUserShortcut(
      c.get('authUser').id,
      id,
      c.req.valid('json'),
    );
    return c.json(ok(updated));
  })
  .delete('/shortcuts/:id', requireAuth, async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('ID pintasan tidak valid');
    await authService.deleteUserShortcut(c.get('authUser').id, id);
    return c.json(ok({ deleted: true }));
  });
