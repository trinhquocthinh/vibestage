import { describe, expect, it } from 'vitest';
import { resolveDisplayedExportQuota } from './studioExportQuota.js';
import type { StudioSessionIdentity } from './studioState.js';

const USER_BASE: Omit<StudioSessionIdentity, 'subscriptionPlan'> = {
  id: 'usr_quota_test',
  email: 'quota@vibestage.test',
  displayName: 'Quota Tester',
};

describe('studioExportQuota domain', () => {
  it('quy đổi đúng trần xuất ảnh mặc định theo gói guest (3), free (20) và pro (500)', () => {
    expect(resolveDisplayedExportQuota(null, null)).toEqual({ remaining: 3, maxDaily: 3 });
    expect(resolveDisplayedExportQuota(undefined, undefined)).toEqual({ remaining: 3, maxDaily: 3 });
    expect(resolveDisplayedExportQuota({ ...USER_BASE, subscriptionPlan: 'free' }, null)).toEqual({
      remaining: 20,
      maxDaily: 20,
    });
    expect(resolveDisplayedExportQuota({ ...USER_BASE, subscriptionPlan: 'pro' }, null)).toEqual({
      remaining: 500,
      maxDaily: 500,
    });
  });

  it('giữ số lượt còn lại từ server khi đã có và chặn giá trị âm về 0', () => {
    expect(resolveDisplayedExportQuota(null, 2)).toEqual({ remaining: 2, maxDaily: 3 });
    expect(resolveDisplayedExportQuota(null, -2)).toEqual({ remaining: 0, maxDaily: 3 });
    expect(resolveDisplayedExportQuota({ ...USER_BASE, subscriptionPlan: 'free' }, 19)).toEqual({
      remaining: 19,
      maxDaily: 20,
    });
    expect(resolveDisplayedExportQuota({ ...USER_BASE, subscriptionPlan: 'pro' }, 499)).toEqual({
      remaining: 499,
      maxDaily: 500,
    });
  });
});
