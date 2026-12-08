import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';

describe('OpenAPI 3.1.0 Contract Endpoint', () => {
  it('serves a valid OpenAPI 3.1.0 document with Zod-derived schemas', async () => {
    const app = createApp();
    const res = await app.request('/api/v1/openapi.json');
    expect(res.status).toBe(200);

    const spec = (await res.json()) as {
      openapi: string;
      info: { title: string; version: string };
      components: { schemas: Record<string, unknown>; securitySchemes: Record<string, unknown> };
      paths: Record<string, unknown>;
    };

    expect(spec.openapi).toBe('3.1.0');
    expect(spec.info.title).toBe('DMS UNIVBI API');
    expect(spec.components.securitySchemes['cookieAuth']).toBeDefined();
    expect(spec.components.schemas['LoginInput']).toBeDefined();
    expect(spec.components.schemas['CreatePostInput']).toBeDefined();
    expect(spec.paths['/api/v1/health/live']).toBeDefined();
    expect(spec.paths['/api/v1/health/ready']).toBeDefined();
  });
});
