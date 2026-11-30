import type { SocialAspectRatio } from '@vibestage/contracts';
import { zipSync, type Zippable } from 'fflate';
import type {
  BrowserDownloadPort,
  BuildCarouselZipInput,
  BuiltCarouselZip,
  SocialExportArchivePort,
} from '../application/ports/socialExportPorts.js';
import { MAX_CAROUSEL_SLIDES } from '../domain/socialExportPlan.js';

const MIN_CAROUSEL_ZIP_SLIDES = 2;
const MAX_SLUG_LENGTH = 48;
const DEFAULT_EXPORT_SLUG = 'vibestage-scene';

function resolveAspectTag(aspectRatio: SocialAspectRatio): string {
  return aspectRatio.replace(':', 'x');
}

function resolveSlideExtension(mimeType?: string): 'png' | 'webp' {
  return mimeType === 'image/webp' ? 'webp' : 'png';
}

// Chuẩn hóa slug tệp xuất về ASCII [a-z0-9-] tối đa 48 ký tự, chặn mọi đường dẫn Zip Slip (BR-024).
export function sanitizeExportSlug(rawSlug: string): string {
  const ascii = rawSlug
    .replace(/[đĐ]/g, 'd')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const cleaned = ascii
    .replace(/\.\./g, '-')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '');

  return cleaned.length > 0 ? cleaned : DEFAULT_EXPORT_SLUG;
}

export function buildSingleSlideFilename(
  slug: string,
  aspectRatio: SocialAspectRatio,
  mimeType: 'image/png' | 'image/webp' = 'image/png',
): string {
  const safeSlug = sanitizeExportSlug(slug);
  const aspectTag = resolveAspectTag(aspectRatio);
  const ext = resolveSlideExtension(mimeType);
  return `${safeSlug}-${aspectTag}.${ext}`;
}

// Đóng gói 2..10 trang Carousel sang tệp ZIP phẳng không nén lại (STORE level 0) phía trình duyệt (BR-024, NFR-3).
export async function buildCarouselZip(input: BuildCarouselZipInput): Promise<BuiltCarouselZip> {
  if (input.slides.length < MIN_CAROUSEL_ZIP_SLIDES || input.slides.length > MAX_CAROUSEL_SLIDES) {
    throw new Error(
      `ERR_CAROUSEL_SLIDE_LIMIT: Số trang đóng gói ZIP phải nằm trong khoảng từ ${MIN_CAROUSEL_ZIP_SLIDES} đến ${MAX_CAROUSEL_SLIDES}.`,
    );
  }

  const entries: Zippable = {};
  const entryNames: string[] = [];

  for (let i = 0; i < input.slides.length; i += 1) {
    const slide = input.slides[i]!;
    if (!(slide.blob instanceof Blob) || slide.blob.size === 0) {
      throw new Error(`Trang ${i + 1} có Blob rỗng, không thể đóng gói ZIP.`);
    }
    const bytes = new Uint8Array(await slide.blob.arrayBuffer());
    if (bytes.byteLength === 0) {
      throw new Error(`Trang ${i + 1} không có dữ liệu nhị phân hợp lệ.`);
    }
    const ext = resolveSlideExtension(slide.mimeType ?? slide.blob.type);
    const entryName = `slide-${String(i + 1).padStart(2, '0')}.${ext}`;
    entries[entryName] = bytes;
    entryNames.push(entryName);
  }

  const zipped = zipSync(entries, { level: 0 });
  const zipCopy = new Uint8Array(zipped.byteLength);
  zipCopy.set(zipped);

  const blob = new Blob([zipCopy], { type: 'application/zip' });
  const filename = `${sanitizeExportSlug(input.slug)}-carousel-${resolveAspectTag(input.aspectRatio)}.zip`;
  return { blob, filename, entryNames, byteLength: zipCopy.byteLength };
}

// Kích hoạt tải tệp phía trình duyệt và dọn dẹp thẻ <a> + ObjectURL ngay trong khối finally.
export function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    throw new Error('Trình duyệt hiện tại không hỗ trợ tải tệp Blob.');
  }
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';

  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1_000);
  }
}

export function createBrowserSocialExportArchiveAdapter(): SocialExportArchivePort {
  return { buildCarouselZip, buildSingleSlideFilename };
}

export function createBrowserDownloadAdapter(): BrowserDownloadPort {
  return { triggerDownload: triggerBrowserBlobDownload };
}
