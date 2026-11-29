import { describe, expect, it } from 'vitest';
import { describeSystemHealth } from './describeSystemHealth.js';

describe('describeSystemHealth', () => {
  it('định dạng độ trễ D1 sang chuỗi tabular chuẩn', () => {
    expect(describeSystemHealth(true, 12.34)).toEqual({ healthy: true, latencyLabel: '12.3 ms' });
  });

  it('chuẩn hóa giá trị độ trễ âm về 0.0 ms', () => {
    expect(describeSystemHealth(false, -5)).toEqual({ healthy: false, latencyLabel: '0.0 ms' });
  });
});
