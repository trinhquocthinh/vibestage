import { createApiApp } from './app.js';

const apiApp = createApiApp();

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) {
      return apiApp.fetch(request, env, ctx);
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
};
