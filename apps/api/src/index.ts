import { ERROR_CODE, type PublicStageViewDto } from '@vibestage/contracts';
import { createApiApp } from './app.js';
import { cleanupExpiredState } from './features/billing/application/cleanupExpiredState.js';
import { createDrizzleStateCleanupRepository } from './features/billing/infrastructure/drizzleStateCleanupRepository.js';
import { createR2OrphanCleanup } from './features/billing/infrastructure/r2OrphanCleanup.js';
import { getPublicStageProfile } from './features/stage-profiles/application/getPublicStageProfile.js';
import { createDrizzlePublicStageProfileRepository } from './features/stage-profiles/infrastructure/drizzlePublicStageProfileRepository.js';
import {
  injectStageOgIntoHtml,
  renderStageServerErrorHtml,
} from './features/stage-profiles/presentation/renderStageHtmlWithOg.js';
import { AppError } from './shared/errors/AppError.js';

const apiApp = createApiApp();

const FALLBACK_SPA_HTML =
  '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>VibeStage</title></head><body><div id="root"></div></body></html>';

const STAGE_HTML_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

function isStageNamespacePath(pathname: string): boolean {
  return pathname === '/stages' || pathname.startsWith('/stages/');
}

function extractPublicStageHandle(pathname: string): string | null {
  const match = /^\/stages\/([^/]+)\/?$/.exec(pathname);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return '';
  }
}

async function loadSpaIndexHtml(request: Request, env: Env): Promise<string> {
  if (!env.ASSETS) return FALLBACK_SPA_HTML;
  try {
    const res = await env.ASSETS.fetch(new Request(new URL('/index.html', request.url)));
    if (res.ok) return await res.text();
  } catch {
    // Fallback an toàn khi ASSETS không khả dụng trong môi trường kiểm thử cục bộ.
  }
  return FALLBACK_SPA_HTML;
}

function buildStageHtmlResponse(
  method: string,
  rendered: { readonly status: 200 | 404 | 500; readonly html: string },
  env: Env,
): Response {
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': STAGE_HTML_CSP,
  });
  if (env.ENVIRONMENT !== 'production' || rendered.status !== 200) {
    headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  return new Response(method === 'HEAD' ? null : rendered.html, {
    status: rendered.status,
    headers,
  });
}

async function handlePublicStageNamespace(request: Request, url: URL, env: Env): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: {
        Allow: 'GET, HEAD',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  }

  const baseHtml = await loadSpaIndexHtml(request, env);
  const stageHandle = extractPublicStageHandle(url.pathname);
  if (stageHandle === null) {
    return buildStageHtmlResponse(request.method, injectStageOgIntoHtml(baseHtml, null, url.origin), env);
  }

  let profile: PublicStageViewDto | null = null;
  try {
    profile = await getPublicStageProfile(stageHandle, createDrizzlePublicStageProfileRepository(env.DB), {
      countView: false,
    });
  } catch (error: unknown) {
    if (!(error instanceof AppError && error.code === ERROR_CODE.ERR_STAGE_NOT_AVAILABLE)) {
      return buildStageHtmlResponse(request.method, renderStageServerErrorHtml(baseHtml), env);
    }
  }

  return buildStageHtmlResponse(request.method, injectStageOgIntoHtml(baseHtml, profile, url.origin), env);
}

interface ScheduledEnv extends Env {
  readonly PUBLIC_BETA_OPENED_AT?: string;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) {
      return apiApp.fetch(request, env, ctx);
    }

    if (isStageNamespacePath(url.pathname)) {
      return handlePublicStageNamespace(request, url, env);
    }

    if (env.ASSETS) {
      const assetResponse = await env.ASSETS.fetch(request);
      if (env.ENVIRONMENT !== 'sit') {
        return assetResponse;
      }
      const headers = new Headers(assetResponse.headers);
      headers.set('X-Robots-Tag', 'noindex, nofollow');
      return new Response(assetResponse.body, { status: assetResponse.status, headers });
    }

    return apiApp.fetch(request, env, ctx);
  },

  async scheduled(controller: ScheduledController, env: ScheduledEnv, ctx: ExecutionContext): Promise<void> {
    const work = (async () => {
      try {
        const summary = await cleanupExpiredState({
          now: new Date(controller.scheduledTime),
          ...(env.PUBLIC_BETA_OPENED_AT ? { publicBetaOpenedAtIso: env.PUBLIC_BETA_OPENED_AT } : {}),
          repo: createDrizzleStateCleanupRepository(env.DB),
          storage: createR2OrphanCleanup(env.MEDIA_BUCKET),
        });
        console.info(JSON.stringify({ event: 'cron.cleanup_completed', ...summary }));
      } catch (error: unknown) {
        console.error(
          JSON.stringify({
            level: 'error',
            event: 'cron.cleanup_failed',
            cron: controller.cron,
            errorMessage: error instanceof Error ? error.message : 'Unknown cron error',
          }),
        );
        throw error;
      }
    })();
    ctx.waitUntil(work);
    await work;
  },
};
