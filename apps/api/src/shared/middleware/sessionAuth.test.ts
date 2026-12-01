import { OpenAPIHono } from '@hono/zod-openapi';
import { ERROR_CODE } from '@vibestage/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { AppError } from '../errors/AppError.js';
import * as actorResolverModule from '../auth/resolveAuthenticatedActor.js';
import { apiErrorHandler } from './errorHandler.js';
import { getAuthenticatedActor, requireSessionAuth } from './sessionAuth.js';

function createSessionTestApp(): OpenAPIHono<ApiBindings> {
  const app = new OpenAPIHono<ApiBindings>();
  app.onError(apiErrorHandler);
  app.post('/api/v1/protected', requireSessionAuth, async (c) => {
    const actor = getAuthenticatedActor(c);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    return c.json({
      actorId: actor.userId,
      subscriptionPlan: actor.subscriptionPlan,
      ignoredBodyActorId: body.actorId ?? null,
    });
  });
  app.get('/api/v1/unprotected-bug', (c) => {
    const actor = getAuthenticatedActor(c);
    return c.json({ actorId: actor.userId });
  });
  return app;
}

describe('sessionAuth middleware (BR-018, E3-S1-T3)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('trả 401 ERR_UNAUTHORIZED khi thiếu cookie hoặc phiên không hợp lệ', async () => {
    vi.spyOn(actorResolverModule, 'resolveAuthenticatedActor').mockRejectedValue(
      new AppError(ERROR_CODE.ERR_UNAUTHORIZED, 401, 'Authentication is required.'),
    );
    const app = createSessionTestApp();

    const res = await app.fetch(new Request('https://vibestage.test/api/v1/protected', { method: 'POST' }), {
      DB: {} as D1Database,
    } as Env);
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(ERROR_CODE.ERR_UNAUTHORIZED);

    const bugRes = await app.fetch(new Request('https://vibestage.test/api/v1/unprotected-bug'), {} as Env);
    expect(bugRes.status).toBe(401);
  });

  it('trả 403 ERR_ACCOUNT_SUSPENDED khi tài khoản phiên đã bị khóa', async () => {
    vi.spyOn(actorResolverModule, 'resolveAuthenticatedActor').mockRejectedValue(
      new AppError(ERROR_CODE.ERR_ACCOUNT_SUSPENDED, 403, 'Suspended'),
    );
    const app = createSessionTestApp();

    const res = await app.fetch(
      new Request('https://vibestage.test/api/v1/protected', {
        method: 'POST',
        headers: { cookie: 'vs_session=raw_suspended' },
      }),
      { DB: {} as D1Database } as Env,
    );
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      ERROR_CODE.ERR_ACCOUNT_SUSPENDED,
    );
  });

  it('gắn actor vào c.var từ phiên máy chủ và bỏ qua actorId/plan giả trong body (BR-018)', async () => {
    vi.spyOn(actorResolverModule, 'resolveAuthenticatedActor').mockResolvedValue({
      userId: 'usr_real_01',
      subscriptionPlan: 'free',
    });
    const app = createSessionTestApp();

    const res = await app.fetch(
      new Request('https://vibestage.test/api/v1/protected', {
        method: 'POST',
        headers: { cookie: 'vs_session=valid_tok', 'content-type': 'application/json' },
        body: JSON.stringify({ actorId: 'usr_forged', subscriptionPlan: 'pro' }),
      }),
      { DB: {} as D1Database } as Env,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      actorId: 'usr_real_01',
      subscriptionPlan: 'free',
      ignoredBodyActorId: 'usr_forged',
    });
  });
});
