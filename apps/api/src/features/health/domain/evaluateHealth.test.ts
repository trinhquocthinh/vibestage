import { describe, expect, it } from 'vitest';
import { evaluateHealth } from './evaluateHealth.js';

describe('evaluateHealth', () => {
  it('làm tròn độ trễ D1 và giữ nguyên tên môi trường', () => {
    expect(evaluateHealth(4.567, 'sit')).toEqual({
      ok: true,
      dbLatencyMs: 4.57,
      environment: 'sit',
    });
  });

  it('chuẩn hóa giá trị độ trễ âm và môi trường rỗng', () => {
    expect(evaluateHealth(-2, '   ')).toEqual({
      ok: true,
      dbLatencyMs: 0,
      environment: 'unknown',
    });
  });
});
