import type { D1Database } from '@cloudflare/workers-types';
import { joinWaitlist } from './application/joinWaitlist.ts';
import { recordEvents } from './application/recordEvents.ts';
import { removeWaitlist } from './application/removeWaitlist.ts';
import { DomainError } from './domain/waitlistPolicy.ts';
import {
  createD1EventRepository,
  createD1RateLimiter,
  createD1WaitlistRepository,
} from './infrastructure/d1WaitlistRepository.ts';
import { hashRateLimitBucket, verifyWaitlistRemovalToken } from './infrastructure/hmacToken.ts';

export interface WorkerEnv {
  readonly DB: D1Database;
  readonly ASSETS: { fetch(input: Request): Promise<Response> };
  readonly SESSION_HMAC_SECRET: string;
  readonly APP_PUBLIC_ORIGIN: string;
  readonly ENVIRONMENT: string;
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
    },
  });
}

function assertSameOriginIfPresent(request: Request, allowedOrigin: string): void {
  const origin = request.headers.get('Origin');
  if (!origin) {
    const fetchSite = request.headers.get('Sec-Fetch-Site');
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      throw new DomainError('ERR_BAD_REQUEST', 400, 'Invalid cross-site request.');
    }
    return;
  }
  const reqOrigin = new URL(request.url).origin;
  if (origin !== allowedOrigin && origin !== reqOrigin) {
    throw new DomainError('ERR_BAD_REQUEST', 400, 'Origin mismatch.');
  }
}

async function handleApiRoute(request: Request, env: WorkerEnv, url: URL): Promise<Response> {
  if (url.pathname === '/api/v1/health' && request.method === 'GET') {
    const started = performance.now();
    await env.DB.prepare('SELECT 1').first();
    const dbLatencyMs = Math.round((performance.now() - started) * 100) / 100;
    return jsonResponse({ ok: true, dbLatencyMs });
  }

  if (!env.SESSION_HMAC_SECRET) {
    throw new Error('Missing SESSION_HMAC_SECRET');
  }
  const secret = env.SESSION_HMAC_SECRET;
  const clientIp = request.headers.get('CF-Connecting-IP') ?? '127.0.0.1';

  if (url.pathname === '/api/v1/waitlist' && request.method === 'POST') {
    assertSameOriginIfPresent(request, env.APP_PUBLIC_ORIGIN);
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new DomainError('ERR_BAD_REQUEST', 400, 'Malformed JSON payload.');
    const rateLimitKey = await hashRateLimitBucket(secret, 'waitlist', clientIp);
    const result = await joinWaitlist(
      { email: body.email, consent: body.consent, ref: body.ref, rateLimitKey },
      { waitlistRepo: createD1WaitlistRepository(env.DB), rateLimiter: createD1RateLimiter(env.DB) },
    );
    return jsonResponse(result, 200);
  }

  if (url.pathname === '/api/v1/waitlist' && request.method === 'DELETE') {
    assertSameOriginIfPresent(request, env.APP_PUBLIC_ORIGIN);
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new DomainError('ERR_BAD_REQUEST', 400, 'Malformed JSON payload.');
    const result = await removeWaitlist(
      { email: body.email, token: body.token },
      {
        waitlistRepo: createD1WaitlistRepository(env.DB),
        verifyToken: (email, token) => verifyWaitlistRemovalToken(secret, email, token),
      },
    );
    return jsonResponse(result, 200);
  }

  if (url.pathname === '/api/v1/events' && request.method === 'POST') {
    assertSameOriginIfPresent(request, env.APP_PUBLIC_ORIGIN);
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new DomainError('ERR_BAD_REQUEST', 400, 'Malformed JSON payload.');
    const rateLimitKey = await hashRateLimitBucket(secret, 'events', clientIp);
    const result = await recordEvents(body, rateLimitKey, {
      eventRepo: createD1EventRepository(env.DB),
      rateLimiter: createD1RateLimiter(env.DB),
    });
    return jsonResponse(result, 202);
  }

  return jsonResponse({ error: { code: 'ERR_NOT_FOUND', message: 'The requested endpoint does not exist.' } }, 404);
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApiRoute(request, env, url);
      } catch (err) {
        if (err instanceof DomainError) {
          return jsonResponse({ error: { code: err.code, message: err.message } }, err.httpStatus);
        }
        return jsonResponse(
          { error: { code: 'ERR_INTERNAL', message: 'An unexpected error occurred. Please try again later.' } },
          500,
        );
      }
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const headers = new Headers(assetResponse.headers);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
      headers.set(k, v);
    }
    return new Response(assetResponse.body, { status: assetResponse.status, headers });
  },
};
