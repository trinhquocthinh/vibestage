import { expect, type Page, type Response } from '@playwright/test';

interface PostedFunnelEvent {
  readonly name: string;
  readonly props?: {
    readonly presetId?: string;
    readonly ref?: string;
    readonly elapsedMsSinceOpen?: number;
  };
}

export interface FunnelEventCollector {
  readonly statuses: readonly number[];
  readonly events: readonly PostedFunnelEvent[];
}

export function attachFunnelEventCollector(page: Page): FunnelEventCollector {
  const statuses: number[] = [];
  const events: PostedFunnelEvent[] = [];
  page.on('response', (res) => {
    if (!res.url().includes('/api/v1/events') || res.request().method() !== 'POST') return;
    statuses.push(res.status());
    const payload = res.request().postDataJSON() as { readonly events?: readonly PostedFunnelEvent[] } | null;
    if (payload?.events) events.push(...payload.events);
  });
  return { statuses, events };
}

export function waitForCommittedFunnelEvent(page: Page): Promise<Response> {
  return page.waitForResponse(
    (res) =>
      res.url().includes('/api/v1/events') &&
      res.request().method() === 'POST' &&
      (res.request().postData() ?? '').includes('social_export_committed'),
  );
}

export async function assertGuestFunnelEventsAndCookie(
  page: Page,
  collector: FunnelEventCollector,
): Promise<void> {
  expect(collector.statuses.length).toBeGreaterThanOrEqual(1);
  for (const status of collector.statuses) expect(status).toBe(202);
  const opened = collector.events.find((ev) => ev.name === 'preset_opened');
  const committed = collector.events.find((ev) => ev.name === 'social_export_committed');
  expect(opened?.props).toMatchObject({ presetId: 'preset_3d_tilt', ref: 'badge' });
  expect(committed?.props).toMatchObject({ presetId: 'preset_3d_tilt', ref: 'badge' });
  expect(committed?.props?.elapsedMsSinceOpen).toBeGreaterThanOrEqual(0);
  expect(committed?.props?.elapsedMsSinceOpen).toBeLessThan(60_000);
  const vsMid = (await page.context().cookies()).find((cookie) => cookie.name === 'vs_mid');
  expect(vsMid?.value).toMatch(/^\d{4}-\d{2}-\d{2}_[0-9a-f]{24,64}$/);
}
