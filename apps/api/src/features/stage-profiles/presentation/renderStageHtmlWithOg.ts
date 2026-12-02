import type { PublicStageViewDto } from '@vibestage/contracts';

const BOT_UA_PATTERN =
  /\b(?:bot|crawler|spider)\b|twitterbot|facebookexternalhit|linkedinbot|slackbot|discordbot|whatsapp|telegrambot|zalobot/i;

const NOT_FOUND_TITLE = 'Stage Not Available — VibeStage';
const UNAVAILABLE_TITLE = 'Stage Temporarily Unavailable — VibeStage';

// Nhận diện yêu cầu prefetch trình duyệt hoặc bot crawler mạng xã hội/tìm kiếm (không chặn Chrome/HeadlessChrome/UA rỗng).
export function isPrefetchOrBotRequest(request: Request): boolean {
  const secPurpose = (request.headers.get('sec-purpose') ?? '').toLowerCase();
  const purpose = (request.headers.get('purpose') ?? '').toLowerCase();
  const xMoz = (request.headers.get('x-moz') ?? '').toLowerCase();
  if (
    secPurpose.includes('prefetch') ||
    secPurpose.includes('prerender') ||
    purpose.includes('prefetch') ||
    xMoz.includes('prefetch')
  ) {
    return true;
  }
  const userAgent = request.headers.get('user-agent') ?? '';
  return userAgent.length > 0 && BOT_UA_PATTERN.test(userAgent);
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function normalizeControlChars(value: string): string {
  let out = '';
  let inControlRun = false;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      if (!inControlRun) {
        if (out.endsWith(' ')) out = out.trimEnd();
        out += ' ';
        inControlRun = true;
      }
    } else {
      if (inControlRun && value[i] === ' ') continue;
      inControlRun = false;
      out += value[i];
    }
  }
  return out.trim();
}

// Kiểm tra an toàn đường dẫn media nội bộ (/media/..., không traversal/backslash/control/whitespace).
function isSafeInternalMediaPath(path: string | null | undefined): path is string {
  if (!path || !path.startsWith('/media/') || path.length <= 7) return false;
  if (path.includes('//') || path.includes('..') || path.includes('\\') || /\s/.test(path)) return false;
  return !hasControlChar(path);
}

// Chuẩn hóa ký tự điều khiển và escape nghiêm ngặt HTML attribute chống XSS / bẻ thẻ <meta> (SPEC-008).
function escapeHtmlAttr(value: string): string {
  return normalizeControlChars(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function replaceTitleTag(html: string, escapedTitle: string): string {
  const titleTag = `<title>${escapedTitle}</title>`;
  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    return html.replace(/<title>[\s\S]*?<\/title>/i, () => titleTag);
  }
  return injectBeforeHeadClose(html, titleTag);
}

function injectBeforeHeadClose(html: string, snippet: string): string {
  const headCloseIdx = html.search(/<\/head>/i);
  if (headCloseIdx < 0) return `${snippet}\n${html}`;
  return `${html.slice(0, headCloseIdx)}${snippet}\n${html.slice(headCloseIdx)}`;
}

function buildPublicStageHeadTags(profile: PublicStageViewDto, origin: string): string {
  const safeTitle = escapeHtmlAttr(`${profile.displayName} (@${profile.handle}) — VibeStage`);
  const rawDescription =
    profile.bio?.trim() || `${profile.displayName} (@${profile.handle}) interactive 3D stage on VibeStage.`;
  const safeDesc = escapeHtmlAttr(rawDescription);
  const safeUrl = escapeHtmlAttr(`${origin}/stages/${profile.handle}`);
  const rawFirstPoster = profile.blocks[0]?.posterUrl ?? null;
  const firstPoster = isSafeInternalMediaPath(rawFirstPoster) ? rawFirstPoster : null;
  const dedicatedOg = isSafeInternalMediaPath(profile.ogPosterUrl) ? profile.ogPosterUrl : null;
  const ogImagePath = dedicatedOg ?? firstPoster;

  const tags: string[] = [
    `    <meta name="description" content="${safeDesc}" />`,
    '    <meta property="og:type" content="profile" />',
    `    <meta property="og:title" content="${safeTitle}" />`,
    `    <meta property="og:description" content="${safeDesc}" />`,
    `    <meta property="og:url" content="${safeUrl}" />`,
    '    <meta property="og:site_name" content="VibeStage" />',
    `    <meta name="twitter:card" content="${ogImagePath ? 'summary_large_image' : 'summary'}" />`,
    `    <meta name="twitter:title" content="${safeTitle}" />`,
    `    <meta name="twitter:description" content="${safeDesc}" />`,
  ];

  if (ogImagePath) {
    const safeOgImage = escapeHtmlAttr(`${origin}${ogImagePath}`);
    tags.push(`    <meta property="og:image" content="${safeOgImage}" />`);
    if (dedicatedOg) {
      tags.push('    <meta property="og:image:width" content="1200" />');
      tags.push('    <meta property="og:image:height" content="630" />');
    }
    tags.push(`    <meta name="twitter:image" content="${safeOgImage}" />`);
  }

  if (firstPoster) {
    tags.push(`    <link rel="preload" as="image" href="${escapeHtmlAttr(firstPoster)}" />`);
  }

  return tags.join('\n');
}

// Bơm thẻ OpenGraph, Twitter Card và preload ScenePoster vào khung index.html của SPA tại Edge Worker (SPEC-008).
export function injectStageOgIntoHtml(
  baseHtml: string,
  profile: PublicStageViewDto | null,
  origin: string,
): { readonly status: 200 | 404; readonly html: string } {
  if (!profile) {
    return { status: 404, html: replaceTitleTag(baseHtml, NOT_FOUND_TITLE) };
  }
  const safeTitle = escapeHtmlAttr(`${profile.displayName} (@${profile.handle}) — VibeStage`);
  const withTitle = replaceTitleTag(baseHtml, safeTitle);
  return { status: 200, html: injectBeforeHeadClose(withTitle, buildPublicStageHeadTags(profile, origin)) };
}

// Render khung SPA an toàn khi gặp lỗi tạm thời ở Edge Worker (không lộ stack trace / chi tiết nội bộ).
export function renderStageServerErrorHtml(baseHtml: string): {
  readonly status: 500;
  readonly html: string;
} {
  return { status: 500, html: replaceTitleTag(baseHtml, UNAVAILABLE_TITLE) };
}
