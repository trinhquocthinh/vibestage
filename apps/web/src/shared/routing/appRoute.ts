// Router nhẹ dùng History API không phụ thuộc thư viện ngoài cho S1 (/), S2 (/studio, /scenes), S7 (/login, /onboarding/terms) và /status.

export type AppRoute =
  | { readonly kind: 'catalog' }
  | { readonly kind: 'studio'; readonly presetRef: string | null; readonly sceneId: string | null }
  | { readonly kind: 'builder' }
  | { readonly kind: 'public_stage'; readonly handle: string }
  | { readonly kind: 'admin_moderation' }
  | { readonly kind: 'settings' }
  | { readonly kind: 'legal'; readonly slug: string | null }
  | { readonly kind: 'login' }
  | { readonly kind: 'onboarding_terms' }
  | { readonly kind: 'status' };

function normalizePathname(rawPath: string): string {
  const withoutQuery = rawPath.split(/[?#]/, 1)[0] ?? '/';
  if (!withoutQuery || withoutQuery === '/') return '/';
  const trimmed = withoutQuery.replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : '/';
}

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function parseLegalRoute(pathname: string): AppRoute | null {
  if (pathname === '/legal') return { kind: 'legal', slug: null };
  if (pathname.startsWith('/legal/')) {
    const rest = pathname.slice('/legal/'.length);
    return { kind: 'legal', slug: rest.length > 0 ? safeDecodeSegment(rest).toLowerCase() : null };
  }
  if (pathname === '/terms') return { kind: 'legal', slug: 'terms' };
  if (pathname === '/privacy') return { kind: 'legal', slug: 'privacy' };
  return null;
}

export function parseAppRoute(rawPathname: string): AppRoute {
  const pathname = normalizePathname(rawPathname);
  const legalRoute = parseLegalRoute(pathname);
  if (legalRoute) return legalRoute;
  if (pathname === '/status' || pathname.startsWith('/status/')) {
    return { kind: 'status' };
  }
  if (pathname === '/admin/moderation' || pathname.startsWith('/admin/moderation/')) {
    return { kind: 'admin_moderation' };
  }
  if (pathname === '/settings' || pathname.startsWith('/settings/')) {
    return { kind: 'settings' };
  }
  if (pathname === '/login' || pathname.startsWith('/login/')) {
    return { kind: 'login' };
  }
  if (pathname === '/onboarding/terms' || pathname.startsWith('/onboarding/terms/')) {
    return { kind: 'onboarding_terms' };
  }
  if (pathname === '/builder' || pathname.startsWith('/builder/')) {
    return { kind: 'builder' };
  }
  if (pathname === '/stages') {
    return { kind: 'public_stage', handle: '' };
  }
  if (pathname.startsWith('/stages/')) {
    const rest = pathname.slice('/stages/'.length);
    if (rest.length === 0 || rest.includes('/')) {
      return { kind: 'public_stage', handle: '' };
    }
    return { kind: 'public_stage', handle: safeDecodeSegment(rest) };
  }
  if (pathname === '/studio') {
    return { kind: 'studio', presetRef: null, sceneId: null };
  }
  if (pathname.startsWith('/studio/')) {
    const rest = pathname.slice('/studio/'.length).split('/', 1)[0] ?? '';
    return {
      kind: 'studio',
      presetRef: rest.length > 0 ? safeDecodeSegment(rest) : null,
      sceneId: null,
    };
  }
  if (pathname.startsWith('/scenes/')) {
    const rest = pathname.slice('/scenes/'.length).split('/', 1)[0] ?? '';
    return {
      kind: 'studio',
      presetRef: null,
      sceneId: rest.length > 0 ? safeDecodeSegment(rest) : null,
    };
  }
  return { kind: 'catalog' };
}

export function readCurrentAppRoute(): AppRoute {
  if (typeof window === 'undefined') return { kind: 'catalog' };
  return parseAppRoute(window.location.pathname);
}

export function readCurrentLocationSearch(): string {
  if (typeof window === 'undefined') return '';
  return window.location.search ?? '';
}

export function buildStudioPresetPath(presetRef: string): string {
  return `/studio/${encodeURIComponent(presetRef)}`;
}

const INTERNAL_ROUTE_ORIGIN = 'https://vibestage.local';
const URL_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

function stripControlChars(raw: string): string {
  let clean = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      clean += raw[i];
    }
  }
  return clean;
}

function sanitizeInternalRoutePath(rawPath: string): string {
  const candidate = stripControlChars(rawPath).trim();
  if (
    candidate.length === 0 ||
    candidate.startsWith('//') ||
    candidate.startsWith('/\\') ||
    candidate.startsWith('\\') ||
    URL_SCHEME_RE.test(candidate)
  ) {
    return '/';
  }
  const normalized = candidate.startsWith('/') ? candidate : `/${candidate}`;
  try {
    const parsed = new URL(normalized, INTERNAL_ROUTE_ORIGIN);
    if (parsed.origin !== INTERNAL_ROUTE_ORIGIN) return '/';
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

export function navigateToAppRoute(path: string): void {
  if (typeof window === 'undefined') return;
  const target = sanitizeInternalRoutePath(path);
  const current = `${window.location.pathname}${window.location.search ?? ''}${window.location.hash ?? ''}`;
  if (current !== target) {
    window.history.pushState({}, '', target);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function handleSpaLinkClick(
  event: {
    readonly metaKey: boolean;
    readonly ctrlKey: boolean;
    readonly shiftKey: boolean;
    readonly altKey: boolean;
    readonly button: number;
    preventDefault(): void;
  },
  path: string,
): void {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  navigateToAppRoute(path);
}
