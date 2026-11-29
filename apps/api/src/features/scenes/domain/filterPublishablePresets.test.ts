import { describe, expect, it } from 'vitest';
import { filterPublishablePresets, type PublishablePresetCandidate } from './filterPublishablePresets.js';

function createCandidate(
  overrides: Partial<PublishablePresetCandidate> & { id: string },
): PublishablePresetCandidate & { id: string } {
  return {
    status: 'active',
    licenseVerified: true,
    tier: 'free',
    category: 'profile-card',
    ...overrides,
  };
}

describe('filterPublishablePresets (SPEC-001, TC-002, BR-004, BR-006)', () => {
  const sampleCatalog = [
    createCandidate({
      id: 'p1',
      tier: 'free',
      category: 'profile-card',
      status: 'active',
      licenseVerified: true,
    }),
    createCandidate({
      id: 'p2',
      tier: 'pro',
      category: 'product-launch',
      status: 'active',
      licenseVerified: true,
    }),
    createCandidate({
      id: 'p3',
      tier: 'free',
      category: 'profile-card',
      status: 'draft',
      licenseVerified: true,
    }),
    createCandidate({
      id: 'p4',
      tier: 'free',
      category: 'profile-card',
      status: 'deprecated',
      licenseVerified: true,
    }),
    createCandidate({
      id: 'p5',
      tier: 'pro',
      category: 'product-launch',
      status: 'active',
      licenseVerified: false,
    }),
  ];

  it('TC-002: loại bỏ mẫu draft, deprecated và mẫu chưa xác thực bản quyền (licenseVerified = false)', () => {
    const result = filterPublishablePresets(sampleCatalog);

    expect(result.map((item) => item.id)).toEqual(['p1', 'p2']);
  });

  it('lọc đúng theo tier (free hoặc pro) trên tập mẫu đủ điều kiện công khai', () => {
    const freeOnly = filterPublishablePresets(sampleCatalog, { tier: 'free' });
    const proOnly = filterPublishablePresets(sampleCatalog, { tier: 'pro' });

    expect(freeOnly.map((item) => item.id)).toEqual(['p1']);
    expect(proOnly.map((item) => item.id)).toEqual(['p2']);
  });

  it('lọc đúng theo category và kết hợp đồng thời category + tier', () => {
    const byCategory = filterPublishablePresets(sampleCatalog, { category: 'product-launch' });
    const combinedEmpty = filterPublishablePresets(sampleCatalog, {
      category: 'product-launch',
      tier: 'free',
    });

    expect(byCategory.map((item) => item.id)).toEqual(['p2']);
    expect(combinedEmpty).toEqual([]);
  });
});
