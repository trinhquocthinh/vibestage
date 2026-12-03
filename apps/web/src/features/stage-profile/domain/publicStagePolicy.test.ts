import { describe, expect, it } from 'vitest';
import {
  buildInitialsMonogram,
  isValidPublicHandleFormat,
  resolveSafeBlockLink,
  resolveSafePosterUrl,
  selectActiveStageBlockId,
} from './publicStagePolicy.js';

describe('publicStagePolicy (SPEC-008, BR-041, BR-045)', () => {
  it('tạo monogram 1-2 ký tự in hoa từ displayName và fallback về handle khi rỗng', () => {
    expect(buildInitialsMonogram('Minh Tran', 'minh-design')).toBe('MT');
    expect(buildInitialsMonogram('  Nguyễn   Quốc   Thịnh ', 'thinh')).toBe('NT');
    expect(buildInitialsMonogram('VibeStage', 'vibestage')).toBe('VI');
    expect(buildInitialsMonogram('   ', 'minh-design')).toBe('MI');
    expect(buildInitialsMonogram('!!!', 'a')).toBe('A');
    expect(buildInitialsMonogram('', '')).toBe('VS');
  });

  it('chỉ chấp nhận targetUrl https: và mailto:, chặn tuyệt đối javascript:/http:/data://evil (BR-045)', () => {
    expect(resolveSafeBlockLink('https://github.com/minh/vibestage')).toEqual({
      href: 'https://github.com/minh/vibestage',
      label: 'github.com/minh/vibestage',
      external: true,
    });
    expect(resolveSafeBlockLink('https://github.com/')).toEqual({
      href: 'https://github.com/',
      label: 'github.com',
      external: true,
    });
    expect(resolveSafeBlockLink('mailto:hello@minh.design')).toEqual({
      href: 'mailto:hello@minh.design',
      label: 'hello@minh.design',
      external: false,
    });

    for (const bad of [
      null,
      '',
      '   ',
      'javascript:alert(1)',
      'http://github.com/minh',
      'data:text/html,<script>alert(1)</script>',
      '//evil.com/phish',
      'ftp://files.example/a',
      'mailto:not-an-email',
      'https://user:pass@github.com/minh',
    ]) {
      expect(resolveSafeBlockLink(bad)).toBeNull();
    }
  });

  it('xác thực định dạng handle công khai 3..30 ký tự ASCII trước khi gọi API', () => {
    expect(isValidPublicHandleFormat('minh-design')).toBe(true);
    expect(isValidPublicHandleFormat('MINH-01')).toBe(true);
    expect(isValidPublicHandleFormat('abc')).toBe(true);

    for (const bad of ['', 'ab', '-abc', 'abc-', 'a'.repeat(31), 'minh_design', 'minh/extra', 'bad\0id']) {
      expect(isValidPublicHandleFormat(bad)).toBe(false);
    }
  });

  it('resolveSafePosterUrl chỉ chấp nhận đường dẫn nội bộ /media/ an toàn, chặn domain ngoài và traversal (BR-041)', () => {
    expect(resolveSafePosterUrl('/media/posters/scn_1/p1.webp')).toBe('/media/posters/scn_1/p1.webp');
    for (const bad of [
      null,
      '',
      '/media/',
      'https://tracker.example/p.png',
      '//evil.com/p.png',
      '/media/../secret.png',
      '/media//evil.png',
      '/media/a\\b.png',
      '/media/a b.png',
      '/media/a\nb.png',
    ]) {
      expect(resolveSafePosterUrl(bad)).toBeNull();
    }
  });

  it('selectActiveStageBlockId chọn tối đa 1 khối hiển thị rõ nhất, ưu tiên preferredBlockId, tắt hẳn khi reducedMotion và bỏ qua contextLost', () => {
    const blockIds = ['b1', 'b2', 'b3'];
    expect(
      selectActiveStageBlockId({
        blockIds,
        visibleRatios: { b1: 0.9, b2: 0.8 },
        preferredBlockId: 'b1',
        prefersReducedMotion: true,
      }),
    ).toBeNull();

    expect(
      selectActiveStageBlockId({
        blockIds,
        visibleRatios: { b1: 0.35, b2: 0.9, b3: 0.5 },
        preferredBlockId: 'b1',
        prefersReducedMotion: false,
      }),
    ).toBe('b1');

    expect(
      selectActiveStageBlockId({
        blockIds,
        visibleRatios: { b1: 0.1, b2: 0.75, b3: 0.75 },
        preferredBlockId: 'b1',
        prefersReducedMotion: false,
      }),
    ).toBe('b2');

    expect(
      selectActiveStageBlockId({
        blockIds,
        visibleRatios: { b1: 0.8, b2: 0.5 },
        preferredBlockId: 'b1',
        prefersReducedMotion: false,
        contextLostBlockIds: new Set(['b1']),
      }),
    ).toBe('b2');

    expect(
      selectActiveStageBlockId({
        blockIds,
        visibleRatios: { b1: 0.24, b2: 0.1 },
        preferredBlockId: null,
        prefersReducedMotion: false,
      }),
    ).toBeNull();
  });
});
