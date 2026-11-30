import { ERROR_CODE } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { hashSessionToken } from '@api/shared/auth/hashSessionToken.js';
import { logoutSession } from './logoutSession.js';
import type { SessionRepositoryPort } from './ports/authPorts.js';

function createSessionRepo(deleteResult: boolean): SessionRepositoryPort {
  return {
    isIdentityBlocked: vi.fn(),
    findIdentityAccount: vi.fn(),
    findUserByVerifiedEmail: vi.fn(),
    linkOAuthIdentity: vi.fn(),
    createSession: vi.fn(),
    deleteActiveSessionByTokenHash: vi.fn().mockResolvedValue(deleteResult),
  };
}

describe('logoutSession (E3-S1-T1)', () => {
  it('ném 401 ERR_UNAUTHORIZED khi thiếu cookie vs_session hoặc phiên không còn hiệu lực', async () => {
    await expect(
      logoutSession({ rawSessionToken: null }, { sessionRepository: createSessionRepo(true) }),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_UNAUTHORIZED, httpStatus: 401 });

    await expect(
      logoutSession(
        { rawSessionToken: 'expired-or-unknown-token' },
        { sessionRepository: createSessionRepo(false), now: () => new Date('2026-11-30T12:00:00.000Z') },
      ),
    ).rejects.toMatchObject({ code: ERROR_CODE.ERR_UNAUTHORIZED, httpStatus: 401 });
  });

  it('băm SHA-256 token phiên trước khi xóa phiên đang hoạt động trên repository', async () => {
    const repo = createSessionRepo(true);
    const now = new Date('2026-11-30T12:00:00.000Z');
    const rawToken = 'ff'.repeat(32);

    const res = await logoutSession(
      { rawSessionToken: rawToken },
      { sessionRepository: repo, now: () => now },
    );
    expect(res).toEqual({ loggedOut: true });
    expect(repo.deleteActiveSessionByTokenHash).toHaveBeenCalledWith(
      await hashSessionToken(rawToken),
      '2026-11-30T12:00:00.000Z',
    );
  });
});
