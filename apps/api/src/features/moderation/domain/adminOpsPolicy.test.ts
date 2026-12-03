import { describe, expect, it } from 'vitest';
import {
  aggregateWeeklyFunnel,
  buildRevokedTemporaryHandle,
  isAlreadyRevokedHandle,
} from './adminOpsPolicy.js';

describe('adminOpsPolicy (E5-S1-T3a, SPEC-017, SPEC-019, BR-053)', () => {
  it('sinh temporaryHandle dạng revoked-<8 ký tự sạch bỏ prf_> và hỗ trợ hậu tố khi trùng UNIQUE', () => {
    expect(buildRevokedTemporaryHandle('prf_Ab12Cd34Ef56')).toBe('revoked-ab12cd34');
    expect(buildRevokedTemporaryHandle('stg_9988_7766_55')).toBe('revoked-99887766');
    expect(buildRevokedTemporaryHandle('prf_Ab12Cd34Ef56', '2')).toBe('revoked-ab12cd34-2');
    expect(buildRevokedTemporaryHandle('prf_Ab12Cd34Ef56', '---!!!')).toBe('revoked-ab12cd34');
    expect(buildRevokedTemporaryHandle('___')).toMatch(/^revoked-[a-z0-9]+$/u);
  });

  it('nhận diện chính xác handle đã bị thu hồi (không phân biệt hoa thường)', () => {
    expect(isAlreadyRevokedHandle('revoked-ab12cd34')).toBe(true);
    expect(isAlreadyRevokedHandle('REVOKED-0001')).toBe(true);
    expect(isAlreadyRevokedHandle('my-revoked-stage')).toBe(false);
  });

  it('gom chỉ số phễu theo tuần UTC (Thứ Hai 00:00Z), tính kích hoạt 60s, tỷ lệ viral và ý định Pro', () => {
    const nowIso = '2026-12-03T12:00:00.000Z'; // Tuần Thứ Hai 2026-11-30T00:00:00.000Z
    const events = [
      { name: 'preset_opened', measurementId: 'm1', elapsedMs: null, occurredAt: '2026-12-01T10:00:00.000Z' },
      { name: 'preset_opened', measurementId: 'm2', elapsedMs: null, occurredAt: '2026-12-01T11:00:00.000Z' },
      {
        name: 'social_export_committed',
        measurementId: 'm1',
        elapsedMs: 42_000,
        occurredAt: '2026-12-01T10:00:42.000Z',
      },
      {
        name: 'social_export_committed',
        measurementId: 'm2',
        elapsedMs: 75_000,
        occurredAt: '2026-12-01T11:01:15.000Z',
      },
      {
        name: 'pro_intent_clicked',
        measurementId: 'm1',
        elapsedMs: null,
        occurredAt: '2026-12-02T09:00:00.000Z',
      },
      {
        name: 'pro_intent_clicked',
        measurementId: 'm3',
        elapsedMs: null,
        occurredAt: '2026-12-02T10:00:00.000Z',
      },
      // Tuần trước đó (Thứ Hai 2026-11-23T00:00:00.000Z):
      {
        name: 'preset_opened',
        measurementId: 'm_prev',
        elapsedMs: null,
        occurredAt: '2026-11-25T08:00:00.000Z',
      },
    ];
    const signups = [
      { signupSource: 'direct', createdAt: '2026-12-01T12:00:00.000Z' },
      { signupSource: 'remix', createdAt: '2026-12-01T13:00:00.000Z' },
      { signupSource: 'badge', createdAt: '2026-12-02T14:00:00.000Z' },
      { signupSource: null, createdAt: '2026-12-02T15:00:00.000Z' },
    ];

    const result = aggregateWeeklyFunnel(events, signups, nowIso, 2);
    expect(result.totalEvents).toBe(7);
    expect(result.weeks).toHaveLength(2);

    const prevWeek = result.weeks[0]!;
    expect(prevWeek.weekStartUtc).toBe('2026-11-23T00:00:00.000Z');
    expect(prevWeek.openedSessions).toBe(1);
    expect(prevWeek.activated60sSessions).toBe(0);
    expect(prevWeek.activationRate60s).toBe(0);

    const currWeek = result.weeks[1]!;
    expect(currWeek.weekStartUtc).toBe('2026-11-30T00:00:00.000Z');
    expect(currWeek.openedSessions).toBe(2);
    expect(currWeek.activated60sSessions).toBe(1);
    expect(currWeek.activationRate60s).toBe(0.5);
    expect(currWeek.totalSignups).toBe(4);
    expect(currWeek.viralSignups).toBe(2);
    expect(currWeek.viralSignupRate).toBe(0.5);
    expect(currWeek.signupSources).toEqual({ direct: 2, remix: 1, badge: 1 });
    expect(currWeek.proIntentCount).toBe(2);
  });

  it('kẹp trần activationRate60s trong [0, 1] ở ranh giới chuyển tuần và bỏ qua elapsedMs âm', () => {
    const nowIso = '2026-12-03T12:00:00.000Z';
    const events = [
      // Phiên m_cross mở ở Chủ Nhật tuần trước nhưng commit ở Thứ Hai tuần mới:
      {
        name: 'preset_opened',
        measurementId: 'm_cross',
        elapsedMs: null,
        occurredAt: '2026-11-29T23:59:40.000Z',
      },
      {
        name: 'preset_opened',
        measurementId: 'm_new',
        elapsedMs: null,
        occurredAt: '2026-11-30T00:00:05.000Z',
      },
      {
        name: 'social_export_committed',
        measurementId: 'm_cross',
        elapsedMs: 30_000,
        occurredAt: '2026-11-30T00:00:10.000Z',
      },
      {
        name: 'social_export_committed',
        measurementId: 'm_new',
        elapsedMs: 25_000,
        occurredAt: '2026-11-30T00:00:30.000Z',
      },
      {
        name: 'social_export_committed',
        measurementId: 'm_neg',
        elapsedMs: -500,
        occurredAt: '2026-11-30T00:01:00.000Z',
      },
    ];

    const result = aggregateWeeklyFunnel(events, [], nowIso, 2);
    const currWeek = result.weeks[1]!;
    expect(currWeek.openedSessions).toBe(1);
    expect(currWeek.activated60sSessions).toBe(2);
    expect(currWeek.activationRate60s).toBe(1);
  });
});
