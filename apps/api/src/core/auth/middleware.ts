import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { env } from '../env.js';
import { ForbiddenError, UnauthorizedError } from '../errors/app-error.js';
import { hasAnyPermission, type AuthUserContext } from '../policy/access-policy.js';
import { loadAuthUserBySessionToken, SESSION_COOKIE_NAME } from './session.js';

export interface AppVariables {
  authUser: AuthUserContext;
  sessionToken: string;
}

export interface ClientMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

const VALID_IP_PATTERN = /^[0-9a-fA-F:.]{2,45}$/;

function normalizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;
  if (value.startsWith('::ffff:')) {
    value = value.slice(7);
  }
  if (value.length > 45 || !VALID_IP_PATTERN.test(value)) {
    return null;
  }
  return value;
}

function getSocketRemoteIp(c: Context): string | null {
  try {
    const info = getConnInfo(c);
    return normalizeIp(info?.remote?.address);
  } catch {
    return null;
  }
}

export function getClientMeta(c: Context): ClientMeta {
  let ipAddress: string | null;

  if (env.TRUST_PROXY) {
    const cfIp = normalizeIp(c.req.header('cf-connecting-ip'));
    const forwarded = normalizeIp(c.req.header('x-forwarded-for')?.split(',')[0]);
    const realIp = normalizeIp(c.req.header('x-real-ip'));
    ipAddress = cfIp ?? forwarded ?? realIp ?? getSocketRemoteIp(c);
  } else {
    ipAddress = getSocketRemoteIp(c);
  }

  const rawUa = c.req.header('user-agent');
  const userAgent = rawUa ? rawUa.slice(0, 500) : null;
  return { ipAddress, userAgent };
}

export function extractSessionToken(c: Context): string | null {
  const cookieToken = getCookie(c, SESSION_COOKIE_NAME);
  if (cookieToken) return cookieToken;

  const authHeader = c.req.header('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim() || null;
  }
  return null;
}

export const requireAuth: MiddlewareHandler<{ Variables: AppVariables }> = async (c, next) => {
  const token = extractSessionToken(c);
  if (!token) {
    throw new UnauthorizedError('Sesi tidak ditemukan. Silakan masuk terlebih dahulu.');
  }

  const authUser = await loadAuthUserBySessionToken(token);
  if (!authUser) {
    throw new UnauthorizedError('Sesi kedaluwarsa atau akun Anda tidak aktif.');
  }

  c.set('authUser', authUser);
  c.set('sessionToken', token);
  await next();
};

export function requirePermission(
  ...requiredPermissions: string[]
): MiddlewareHandler<{ Variables: AppVariables }> {
  return async (c, next) => {
    const authUser = c.get('authUser');
    if (!authUser) {
      throw new UnauthorizedError();
    }

    if (!hasAnyPermission(authUser, requiredPermissions)) {
      throw new ForbiddenError('Anda tidak memiliki izin untuk melakukan tindakan ini.');
    }

    await next();
  };
}
