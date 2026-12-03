import { describe, expect, it } from 'vitest';
import { computeInitials, isExactDeleteConfirmation, summarizeStageStats } from './accountSettingsPolicy.js';

describe('accountSettingsPolicy (E5-S2-T2, DC §5 S8, SPEC-014, SPEC-015)', () => {
  it('tính monogram chữ cái đầu an toàn từ displayName và fallback khi rỗng', () => {
    expect(computeInitials('Minh Tran')).toBe('MT');
    expect(computeInitials('  alice  ')).toBe('AL');
    expect(computeInitials('Nguyen Van An')).toBe('NA');
    expect(computeInitials('   ')).toBe('VS');
  });

  it('chỉ bật xác nhận xóa tài khoản khi nhập khớp chính xác "DELETE"', () => {
    expect(isExactDeleteConfirmation('DELETE')).toBe(true);
    expect(isExactDeleteConfirmation('delete')).toBe(false);
    expect(isExactDeleteConfirmation('DELETE ')).toBe(false);
    expect(isExactDeleteConfirmation('')).toBe(false);
  });

  it('tổng hợp thống kê cơ bản từ StageProfile + danh sách scenes thật (SPEC-015)', () => {
    expect(
      summarizeStageStats({
        profile: {
          handle: 'minh-design',
          blocks: [{ status: 'published' }, { status: 'published' }, { status: 'archived_by_downgrade' }],
        },
        profileViews: 1248,
        scenes: [{ remixCount: 3 }, { remixCount: 7 }, { remixCount: 0 }],
      }),
    ).toEqual({
      handle: 'minh-design',
      profileViews: 1248,
      sceneCount: 3,
      totalRemixes: 10,
      activeBlockCount: 2,
    });

    expect(summarizeStageStats({ profile: null, profileViews: 0, scenes: [] })).toEqual({
      handle: null,
      profileViews: 0,
      sceneCount: 0,
      totalRemixes: 0,
      activeBlockCount: 0,
    });
  });
});
