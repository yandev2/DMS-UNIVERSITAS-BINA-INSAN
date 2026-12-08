import type { ApiErrorResponse, ApiSuccessResponse } from '@dms/shared';

export function ok<T, M = Record<string, unknown>>(data: T, meta?: M): ApiSuccessResponse<T, M> {
  return meta !== undefined ? { success: true, data, meta } : { success: true, data };
}

export function fail(
  code: string,
  message: string,
  details?: unknown,
  requestId?: string,
): ApiErrorResponse {
  return {
    success: false,
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
      ...(requestId ? { requestId } : {}),
    },
  };
}
