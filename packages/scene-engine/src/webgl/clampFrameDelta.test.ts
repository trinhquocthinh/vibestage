import { describe, expect, it } from 'vitest';
import { clampFrameDelta } from './clampFrameDelta.js';

describe('clampFrameDelta', () => {
  it('trả về 0 với giá trị âm hoặc không hữu hạn', () => {
    expect(clampFrameDelta(-0.1)).toBe(0);
    expect(clampFrameDelta(Number.NaN)).toBe(0);
  });

  it('giới hạn bước thời gian tối đa theo trần mặc định 50ms', () => {
    expect(clampFrameDelta(0.016)).toBe(0.016);
    expect(clampFrameDelta(0.45)).toBe(0.05);
  });
});
