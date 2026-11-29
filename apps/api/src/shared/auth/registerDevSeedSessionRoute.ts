import type { OpenAPIHono } from '@hono/zod-openapi';
import { ERROR_CODE } from '@vibestage/contracts';
import { z } from 'zod';
import type { ApiBindings } from '../../features/health/presentation/healthRoutes.js';
import { createDbClient } from '../db/createDbClient.js';
import { sessions, users } from '../db/schema/users.js';
import { AppError } from '../errors/AppError.js';
import { hashSessionToken, SESSION_COOKIE_NAME } from './hashSessionToken.js';

const DEV_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const DevSeedSessionBodySchema = z.object({
  userKey: z
    .string()
    .regex(/^[a-z0-9_-]{1,24}$/)
    .default('dev'),
  plan: z.enum(['free', 'pro']).default('free'),
});

function generateRandomHexToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function parseOptionalSeedBody(request: Request): Promise<z.infer<typeof DevSeedSessionBodySchema>> {
  const rawText = await request.text();
  if (rawText.trim().length === 0) {
    return DevSeedSessionBodySchema.parse({});
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }

  const parsed = DevSeedSessionBodySchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 400, 'Malformed request payload.');
  }
  return parsed.data;
}

async function upsertDevUserAndSession(dbBinding: D1Database, userKey: string, plan: 'free' | 'pro') {
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + DEV_SESSION_TTL_MS).toISOString();
  const userId = `usr_dev_${userKey}`;
  const email = `${userKey}@dev.vibestage.local`;
  const displayName = `Dev ${userKey}`;

  const db = createDbClient(dbBinding);
  await db
    .insert(users)
    .values({
      id: userId,
      email,
      displayName,
      subscriptionPlan: plan,
      accountStatus: 'active',
      preferredLocale: 'en',
      acceptedTermsAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: users.id,
      set: { subscriptionPlan: plan, accountStatus: 'active', updatedAt: nowIso },
    });

  const rawToken = generateRandomHexToken();
  const tokenHash = await hashSessionToken(rawToken);
  await db.insert(sessions).values({
    id: `ses_${crypto.randomUUID()}`,
    userId,
    tokenHash,
    expiresAt,
    createdAt: nowIso,
  });

  return { rawToken, user: { id: userId, email, displayName, subscriptionPlan: plan } };
}

// Endpoint nội bộ local/sit để khởi tạo phiên thử nghiệm (không đưa vào OpenAPI công khai).
export function registerDevSeedSessionRoute(app: OpenAPIHono<ApiBindings>): void {
  app.post('/api/v1/dev/seed-session', async (c) => {
    const environment = c.env.ENVIRONMENT;
    if (environment !== 'local' && environment !== 'sit') {
      throw new AppError(ERROR_CODE.ERR_NOT_FOUND, 404, 'The requested endpoint does not exist.');
    }

    if (c.req.header('sec-fetch-site') === 'cross-site') {
      throw new AppError(ERROR_CODE.ERR_BAD_REQUEST, 403, 'Cross-site requests are not allowed.');
    }

    const { userKey, plan } = await parseOptionalSeedBody(c.req.raw);
    const { rawToken, user } = await upsertDevUserAndSession(c.env.DB, userKey, plan);
    const secureFlag = environment === 'sit' ? '; Secure' : '';

    c.header('Set-Cookie', `${SESSION_COOKIE_NAME}=${rawToken}; HttpOnly; Path=/; SameSite=Lax${secureFlag}`);
    return c.json({ user }, 200);
  });
}
