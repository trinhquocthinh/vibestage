import { describe, expect, it } from 'vitest';
import { checkHealth } from './checkHealth.js';

describe('checkHealth', () => {
  it('trả về trạng thái khỏe kèm độ trễ đo từ HealthProbePort', async () => {
    const result = await checkHealth('sit', { pingMs: async () => 7.25 });
    expect(result).toEqual({
      ok: true,
      dbLatencyMs: 7.25,
      environment: 'sit',
    });
  });
});
