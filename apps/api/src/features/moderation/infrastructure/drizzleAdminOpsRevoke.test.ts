import { describe, expect, it, vi } from 'vitest';
import { executeRevokeHandleAtomically } from './drizzleAdminOpsRevoke.js';

const BASE_INPUT = {
  profileId: 'prf_Ab12Cd34Ef56',
  originalHandle: 'nike-official',
  temporaryHandle: 'revoked-ab12cd34',
  reason: 'Trademark claim',
  adminEmail: 'admin@vibestage.test',
  auditLogId: 'aud_1',
  nowIso: '2026-12-03T12:00:00.000Z',
};

function createFakeD1(
  batchImpl: () => Promise<
    ReadonlyArray<{ readonly success: true; readonly meta: { readonly changes: number } }>
  >,
): D1Database {
  const prepare = vi.fn(() => ({
    bind: vi.fn((...args: unknown[]) => ({ args })),
  }));
  return { prepare, batch: vi.fn(batchImpl) } as unknown as D1Database;
}

describe('executeRevokeHandleAtomically (chống race condition & retry UNIQUE)', () => {
  it('trả về applied=false khi câu UPDATE có điều kiện lower(handle) không khớp dòng nào', async () => {
    const db = createFakeD1(async () => [
      { success: true, meta: { changes: 0 } },
      { success: true, meta: { changes: 0 } },
      { success: true, meta: { changes: 0 } },
    ]);

    const res = await executeRevokeHandleAtomically(db, BASE_INPUT);
    expect(res).toEqual({ applied: false, temporaryHandle: 'revoked-ab12cd34' });
  });

  it('thử lại 1 lần với hậu tố ngẫu nhiên khi db.batch ném lỗi UNIQUE trên stage_profiles.handle', async () => {
    let calls = 0;
    const db = createFakeD1(async () => {
      calls += 1;
      if (calls === 1) {
        throw new Error('D1_ERROR: UNIQUE constraint failed: stage_profiles.handle');
      }
      return [
        { success: true, meta: { changes: 1 } },
        { success: true, meta: { changes: 1 } },
        { success: true, meta: { changes: 1 } },
      ];
    });

    const res = await executeRevokeHandleAtomically(db, BASE_INPUT);
    expect(calls).toBe(2);
    expect(res.applied).toBe(true);
    expect(res.temporaryHandle).toMatch(/^revoked-ab12cd34-[a-z0-9]{6}$/u);
    expect(res.temporaryHandle).not.toBe(BASE_INPUT.temporaryHandle);
  });
});
