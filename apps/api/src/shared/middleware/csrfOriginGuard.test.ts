import { OpenAPIHono } from '@hono/zod-openapi';
import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { apiErrorHandler } from './errorHandler.js';
import { createCsrfOriginGuard } from './csrfOriginGuard.js';

const APP_ORIGIN = 'https://vibestage-sit.toniboy.io.vn';

function createTestApp(): OpenAPIHono<ApiBindings> {
  const app = new OpenAPIHono<ApiBindings>();
  app.onError(apiErrorHandler);
  app.use('/api/*', createCsrfOriginGuard());
  app.get('/api/v1/scene-presets', (c) => c.json({ ok: true }, 200));
  app.post('/api/v1/scenes', (c) => c.json({ ok: true }, 200));
  app.patch('/api/v1/scenes/scn_1', (c) => c.json({ ok: true }, 200));
  app.delete('/api/v1/accounts/me', (c) => c.json({ ok: true }, 200));
  app.post('/api/v1/webhooks', (c) => c.json({ ok: true }, 200));
  app.post('/api/v1/webhooks/polar', (c) => c.json({ ok: true }, 200));
  return app;
}

function send(
  app: OpenAPIHono<ApiBindings>,
  path: string,
  method: string,
  headers: Record<string, string> = {},
) {
  return app.fetch(new Request(`${APP_ORIGIN}${path}`, { method, headers }), {
    APP_PUBLIC_ORIGIN: APP_ORIGIN,
    ENVIRONMENT: 'sit',
  } as unknown as Env);
}

describe('createCsrfOriginGuard (TS §5.1, [INFO-E2-01])', () => {
  it('cho phép GET/HEAD/OPTIONS kể cả khi Origin hoặc Sec-Fetch-Site khác miền và miễn trừ webhook', async () => {
    const app = createTestApp();
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      const res = await send(app, '/api/v1/scene-presets', method, {
        origin: 'https://evil.example',
        'sec-fetch-site': 'cross-site',
      });
      expect(res.status).not.toBe(403);
    }

    for (const webhookPath of ['/api/v1/webhooks', '/api/v1/webhooks/polar']) {
      const res = await send(app, webhookPath, 'POST', {
        origin: 'https://polar.sh',
        'sec-fetch-site': 'cross-site',
      });
      expect(res.status).toBe(200);
    }
  });

  it('chặn 403 ERR_BAD_REQUEST với mọi phương thức ghi khi Sec-Fetch-Site, Origin hoặc Referer bất hợp lệ', async () => {
    const app = createTestApp();
    const cases: Array<[string, string, Record<string, string>]> = [
      ['/api/v1/scenes', 'POST', { 'sec-fetch-site': 'cross-site' }],
      ['/api/v1/scenes/scn_1', 'PATCH', { 'sec-fetch-site': 'same-site' }],
      ['/api/v1/accounts/me', 'DELETE', { origin: 'https://evil.example' }],
      ['/api/v1/scenes', 'POST', { origin: 'null' }],
      ['/api/v1/scenes', 'POST', { origin: 'not-a-valid-url' }],
      ['/api/v1/scenes', 'POST', { referer: 'https://evil.example/attack' }],
      ['/api/v1/scenes', 'POST', { 'sec-fetch-site': 'none', referer: 'https://evil.example/x' }],
      ['/api/v1/scenes', 'POST', { referer: 'not-a-valid-referer' }],
    ];

    for (const [path, method, headers] of cases) {
      const res = await send(app, path, method, headers);
      expect(res.status).toBe(403);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe(ERROR_CODE.ERR_BAD_REQUEST);
    }
  });

  it('cho phép phương thức ghi khi Origin/Sec-Fetch-Site cùng nguồn hoặc client phi trình duyệt không gửi header nguồn', async () => {
    const app = createTestApp();
    const sameOriginRes = await send(app, '/api/v1/scenes', 'POST', {
      origin: APP_ORIGIN,
      'sec-fetch-site': 'same-origin',
    });
    expect(sameOriginRes.status).toBe(200);

    const refererRes = await send(app, '/api/v1/scenes', 'POST', {
      referer: `${APP_ORIGIN}/studio/3d-tilt-card`,
    });
    expect(refererRes.status).toBe(200);

    const cliRes = await send(app, '/api/v1/scenes', 'POST', {});
    expect(cliRes.status).toBe(200);
  });
});
