import { OpenAPIHono } from '@hono/zod-openapi';
import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { AppError } from '../errors/AppError.js';
import { apiErrorHandler } from './errorHandler.js';
import { createAdminAuthMiddleware, type AccessJwtVerifier } from './adminAuth.js';

interface TestAdminEnv extends Env {
  ADMIN_EMAILS?: string;
}

function createTestEnv(overrides: Partial<TestAdminEnv> = {}): TestAdminEnv {
  return {
    ENVIRONMENT: 'local',
    APP_PUBLIC_ORIGIN: 'http://localhost:5173',
    CF_ACCESS_TEAM_DOMAIN: 'https://toniboy.cloudflareaccess.com',
    CF_ACCESS_AUD: 'local-dev-aud',
    ADMIN_EMAILS: 'admin@vibestage.test',
    ...overrides,
  } as TestAdminEnv;
}

function createAdminTestApp(verifier: AccessJwtVerifier): OpenAPIHono<ApiBindings> {
  const app = new OpenAPIHono<ApiBindings>();
  app.onError(apiErrorHandler);
  app.use('/api/v1/admin/*', createAdminAuthMiddleware(verifier));
  app.get('/api/v1/admin/ping', (c) => c.json({ admin: c.get('admin') ?? null }, 200));
  return app;
}

describe('adminAuth middleware (E5-S1-T1, TC-052, TC-067)', () => {
  it('trả 401 ERR_ACCESS_JWT_INVALID và Cache-Control: no-store khi thiếu cả Access JWT lẫn vs_session (TC-067a)', async () => {
    const verify = vi.fn<AccessJwtVerifier['verify']>();
    const app = createAdminTestApp({ verify });

    const res = await app.fetch(new Request('http://localhost:5173/api/v1/admin/ping'), createTestEnv());
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      ERROR_CODE.ERR_ACCESS_JWT_INVALID,
    );
    expect(verify).not.toHaveBeenCalled();
  });

  it('trả 403 ERR_FORBIDDEN_ADMIN_ONLY khi thiếu Access JWT nhưng có cookie phiên user vs_session (TC-052, TC-067c)', async () => {
    const verify = vi.fn<AccessJwtVerifier['verify']>();
    const app = createAdminTestApp({ verify });

    const res = await app.fetch(
      new Request('http://localhost:5173/api/v1/admin/ping', {
        headers: { cookie: 'vs_session=valid_user_session_token' },
      }),
      createTestEnv(),
    );
    expect(res.status).toBe(403);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      ERROR_CODE.ERR_FORBIDDEN_ADMIN_ONLY,
    );
    expect(verify).not.toHaveBeenCalled();
  });

  it('trả 401 ERR_ACCESS_JWT_INVALID khi Access JWT không hợp lệ dù có kèm vs_session', async () => {
    const verify = vi
      .fn<AccessJwtVerifier['verify']>()
      .mockRejectedValue(new AppError(ERROR_CODE.ERR_ACCESS_JWT_INVALID, 401, 'Invalid token.'));
    const app = createAdminTestApp({ verify });

    const res = await app.fetch(
      new Request('http://localhost:5173/api/v1/admin/ping', {
        headers: {
          'Cf-Access-Jwt-Assertion': 'bad.jwt.token',
          cookie: 'vs_session=user_session',
        },
      }),
      createTestEnv(),
    );
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      ERROR_CODE.ERR_ACCESS_JWT_INVALID,
    );
  });

  it('trả 403 ERR_FORBIDDEN_ADMIN_ONLY khi email ngoài ADMIN_EMAILS hoặc ADMIN_EMAILS trống (fail-closed, TC-067b)', async () => {
    const verify = vi
      .fn<AccessJwtVerifier['verify']>()
      .mockResolvedValue({ email: 'outsider@vibestage.test' });
    const app = createAdminTestApp({ verify });

    const outsiderRes = await app.fetch(
      new Request('http://localhost:5173/api/v1/admin/ping', {
        headers: { 'Cf-Access-Jwt-Assertion': 'valid.jwt.outsider' },
      }),
      createTestEnv({ ADMIN_EMAILS: 'admin@vibestage.test' }),
    );
    expect(outsiderRes.status).toBe(403);
    expect(((await outsiderRes.json()) as { error: { code: string } }).error.code).toBe(
      ERROR_CODE.ERR_FORBIDDEN_ADMIN_ONLY,
    );

    verify.mockResolvedValue({ email: 'admin@vibestage.test' });
    const emptyAllowlistRes = await app.fetch(
      new Request('http://localhost:5173/api/v1/admin/ping', {
        headers: { 'Cf-Access-Jwt-Assertion': 'valid.jwt.admin' },
      }),
      createTestEnv({ ADMIN_EMAILS: '  ,  ' }),
    );
    expect(emptyAllowlistRes.status).toBe(403);
    expect(((await emptyAllowlistRes.json()) as { error: { code: string } }).error.code).toBe(
      ERROR_CODE.ERR_FORBIDDEN_ADMIN_ONLY,
    );
  });

  it('ưu tiên header Cf-Access-Jwt-Assertion hơn cookie, khớp ADMIN_EMAILS không phân biệt hoa thường và gắn c.var.admin', async () => {
    const verify = vi.fn<AccessJwtVerifier['verify']>().mockResolvedValue({ email: 'Admin@VibeStage.Test' });
    const app = createAdminTestApp({ verify });

    const res = await app.fetch(
      new Request('http://localhost:5173/api/v1/admin/ping', {
        headers: {
          'Cf-Access-Jwt-Assertion': 'header.jwt.value',
          cookie: 'CF_Authorization=cookie.jwt.value',
        },
      }),
      createTestEnv({ ADMIN_EMAILS: '  ops@vibestage.test , ADMIN@vibestage.test , ' }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ admin: { email: 'admin@vibestage.test' } });
    expect(verify).toHaveBeenCalledWith({
      token: 'header.jwt.value',
      teamDomain: 'https://toniboy.cloudflareaccess.com',
      expectedAud: 'local-dev-aud',
    });
  });

  it('fallback trích token từ cookie CF_Authorization khi không có header Cf-Access-Jwt-Assertion', async () => {
    const verify = vi.fn<AccessJwtVerifier['verify']>().mockResolvedValue({ email: 'admin@vibestage.test' });
    const app = createAdminTestApp({ verify });

    const res = await app.fetch(
      new Request('http://localhost:5173/api/v1/admin/ping', {
        headers: { cookie: 'vs_session=user_cookie; CF_Authorization=cookie.jwt.only' },
      }),
      createTestEnv(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ admin: { email: 'admin@vibestage.test' } });
    expect(verify).toHaveBeenCalledWith({
      token: 'cookie.jwt.only',
      teamDomain: 'https://toniboy.cloudflareaccess.com',
      expectedAud: 'local-dev-aud',
    });
  });

  it('trả 401 ERR_ACCESS_JWT_INVALID khi gửi header Cf-Access-Jwt-Assertion rỗng/khoảng trắng dù có vs_session hay CF_Authorization', async () => {
    const verify = vi.fn<AccessJwtVerifier['verify']>().mockResolvedValue({ email: 'admin@vibestage.test' });
    const app = createAdminTestApp({ verify });

    const withUserSession = await app.fetch(
      new Request('http://localhost:5173/api/v1/admin/ping', {
        headers: { 'Cf-Access-Jwt-Assertion': '   ', cookie: 'vs_session=user_session' },
      }),
      createTestEnv(),
    );
    expect(withUserSession.status).toBe(401);
    expect(withUserSession.headers.get('cache-control')).toBe('no-store');
    expect(((await withUserSession.json()) as { error: { code: string } }).error.code).toBe(
      ERROR_CODE.ERR_ACCESS_JWT_INVALID,
    );

    const withAccessCookie = await app.fetch(
      new Request('http://localhost:5173/api/v1/admin/ping', {
        headers: { 'Cf-Access-Jwt-Assertion': '   ', cookie: 'CF_Authorization=valid.cookie.jwt' },
      }),
      createTestEnv(),
    );
    expect(withAccessCookie.status).toBe(401);
    expect(((await withAccessCookie.json()) as { error: { code: string } }).error.code).toBe(
      ERROR_CODE.ERR_ACCESS_JWT_INVALID,
    );
    expect(verify).not.toHaveBeenCalled();
  });
});
