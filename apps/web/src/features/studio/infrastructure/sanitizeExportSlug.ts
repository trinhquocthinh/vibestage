const MAX_SLUG_LENGTH = 48;
const DEFAULT_EXPORT_SLUG = 'vibestage-scene';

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
