import { ERROR_CODE, type SubscriptionPlan } from '@vibestage/contracts';
import { describe, expect, it, vi } from 'vitest';
import { signSignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import { commitSocialExport } from './commitSocialExport.js';
import { EXPORT_TOKEN_DOMAIN_TAG } from './exportTokenPayload.js';
import type {
  CommitDailyExportResult,
  QuotaPolicyRecord,
  SocialExportQuotaRepositoryPort,
} from './ports/socialExportQuotaRepositoryPort.js';

const SECRET = 'unit-test-quota-secret-value-at-least-32-chars';

const POLICIES: Record<SubscriptionPlan, QuotaPolicyRecord> = {
  guest: { plan: 'guest', maxDailySocialExports: 3, maxCarouselSlides: 10, maxDailyExportsPerNetwork: 30 },
  free: { plan: 'free', maxDailySocialExports: 20, maxCarouselSlides: 10, maxDailyExportsPerNetwork: 30 },
  pro: { plan: 'pro', maxDailySocialExports: 500, maxCarouselSlides: 10, maxDailyExportsPerNetwork: 100 },
};

function makeRepo(commitResult: CommitDailyExportResult): SocialExportQuotaRepositoryPort {
  return {
    findQuotaPolicyByPlan: async (plan) => POLICIES[plan] ?? null,
    getDailyExportCount: vi.fn(async () => 0),
    commitDailyExportAtomically: vi.fn(async () => commitResult),
  };
}

async function createToken(overrides: Record<string, unknown> = {}) {
  const nowMs = Date.parse('2026-11-30T10:00:00.000Z');
  return signSignedToken(
    SECRET,
    EXPORT_TOKEN_DOMAIN_TAG,
    JSON.stringify({
      v: 1,
      actorKey: 'g:deadbeef',
      plan: 'guest',
      utcDate: '2026-11-30',
      nonce: 'n-1',
      iat: nowMs,
      exp: nowMs + 300_000,
      ...overrides,
    }),
  );
}

describe('commitSocialExport use case (E2-S3-T1)', () => {
  it('trừ đúng 1 lượt khi token hợp lệ và hỗ trợ phát lại idempotent không trừ đúp', async () => {
    const token = await createToken();
    const now = () => new Date('2026-11-30T10:02:00.000Z');

    const first = await commitSocialExport(
      {
        actor: { kind: 'guest', plan: 'guest', userId: null },
        quotaSecret: SECRET,
        body: { exportToken: token },
      },
      { quotaRepository: makeRepo({ status: 'committed', exportCount: 3 }), now },
    );
    expect(first).toEqual({ committed: true, idempotentReplay: false, remainingDailyQuota: 0 });

    const replay = await commitSocialExport(
      {
        actor: { kind: 'guest', plan: 'guest', userId: null },
        quotaSecret: SECRET,
        body: { exportToken: token },
      },
      { quotaRepository: makeRepo({ status: 'idempotent_replay', exportCount: 3 }), now },
    );
    expect(replay).toEqual({ committed: true, idempotentReplay: true, remainingDailyQuota: 0 });
  });

  it('trả 429 ERR_DAILY_QUOTA_EXCEEDED khi commit vượt trần nguyên tử', async () => {
    const token = await createToken();
    await expect(
      commitSocialExport(
        {
          actor: { kind: 'guest', plan: 'guest', userId: null },
          quotaSecret: SECRET,
          body: { exportToken: token },
        },
        {
          quotaRepository: makeRepo({ status: 'quota_exceeded', exportCount: 3 }),
          now: () => new Date('2026-11-30T10:02:00.000Z'),
        },
      ),
    ).rejects.toMatchObject({ httpStatus: 429, code: ERROR_CODE.ERR_DAILY_QUOTA_EXCEEDED });
  });

  it('trả 400 ERR_BAD_REQUEST khi token sai chữ ký hoặc đã quá hạn TTL 5 phút', async () => {
    const expiredToken = await createToken({ exp: Date.parse('2026-11-30T10:01:00.000Z') });
    const repo = makeRepo({ status: 'committed', exportCount: 1 });

    await expect(
      commitSocialExport(
        {
          actor: { kind: 'guest', plan: 'guest', userId: null },
          quotaSecret: SECRET,
          body: { exportToken: 'tampered.token' },
        },
        { quotaRepository: repo, now: () => new Date('2026-11-30T10:02:00.000Z') },
      ),
    ).rejects.toMatchObject({ httpStatus: 400, code: ERROR_CODE.ERR_BAD_REQUEST });

    await expect(
      commitSocialExport(
        {
          actor: { kind: 'guest', plan: 'guest', userId: null },
          quotaSecret: SECRET,
          body: { exportToken: expiredToken },
        },
        { quotaRepository: repo, now: () => new Date('2026-11-30T10:02:00.000Z') },
      ),
    ).rejects.toMatchObject({ httpStatus: 400, code: ERROR_CODE.ERR_BAD_REQUEST });
  });

  it('ràng buộc chủ sở hữu token member: guest nhận 401, tài khoản khác nhận 403', async () => {
    const memberToken = await createToken({ actorKey: 'u:usr_owner', plan: 'free' });
    const repo = makeRepo({ status: 'committed', exportCount: 1 });
    const now = () => new Date('2026-11-30T10:02:00.000Z');

    await expect(
      commitSocialExport(
        {
          actor: { kind: 'guest', plan: 'guest', userId: null },
          quotaSecret: SECRET,
          body: { exportToken: memberToken },
        },
        { quotaRepository: repo, now },
      ),
    ).rejects.toMatchObject({ httpStatus: 401, code: ERROR_CODE.ERR_UNAUTHORIZED });

    await expect(
      commitSocialExport(
        {
          actor: { kind: 'member', plan: 'free', userId: 'usr_other' },
          quotaSecret: SECRET,
          body: { exportToken: memberToken },
        },
        { quotaRepository: repo, now },
      ),
    ).rejects.toMatchObject({ httpStatus: 403, code: ERROR_CODE.ERR_FORBIDDEN_NOT_OWNER });

    const ownerCommit = await commitSocialExport(
      {
        actor: { kind: 'member', plan: 'free', userId: 'usr_owner' },
        quotaSecret: SECRET,
        body: { exportToken: memberToken },
      },
      { quotaRepository: repo, now },
    );
    expect(ownerCommit).toEqual({ committed: true, idempotentReplay: false, remainingDailyQuota: 19 });
  });

  it('BR-056: truyền networkKey xuống repo, tính remaining theo min(cookie, network) và chặn 403 khi cookie guest khác chủ token', async () => {
    const guestBToken = await createToken({
      actorKey: 'g:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      networkKey: 'n:0123456789abcdef',
    });
    const guestACookieVal = await signSignedToken(
      SECRET,
      'vibestage:guest-quota:v1',
      JSON.stringify({ v: 1, gid: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }),
    );
    const repo = makeRepo({ status: 'committed', exportCount: 1, networkExportCount: 29 });
    const now = () => new Date('2026-11-30T10:02:00.000Z');

    await expect(
      commitSocialExport(
        {
          actor: { kind: 'guest', plan: 'guest', userId: null },
          cookieHeader: `vs_guest_q=${guestACookieVal}`,
          quotaSecret: SECRET,
          body: { exportToken: guestBToken },
        },
        { quotaRepository: repo, now },
      ),
    ).rejects.toMatchObject({ httpStatus: 403, code: ERROR_CODE.ERR_FORBIDDEN_NOT_OWNER });

    const ok = await commitSocialExport(
      {
        actor: { kind: 'guest', plan: 'guest', userId: null },
        quotaSecret: SECRET,
        body: { exportToken: guestBToken },
      },
      { quotaRepository: repo, now },
    );
    expect(ok).toEqual({ committed: true, idempotentReplay: false, remainingDailyQuota: 1 });
    expect(repo.commitDailyExportAtomically).toHaveBeenCalledWith(
      expect.objectContaining({
        actorKey: 'g:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        networkKey: 'n:0123456789abcdef',
        maxDailyExportsPerNetwork: 30,
      }),
    );
  });
});
