import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { useSystemHealth } from './useSystemHealth.js';

function Probe() {
  const state = useSystemHealth({
    fetchHealth: async () => ({ ok: true, dbLatencyMs: 1.5, environment: 'local' }),
  });
  return (
    <output data-status={state.status} data-refresh={typeof state.refresh}>
      {state.environment}
    </output>
  );
}

describe('useSystemHealth', () => {
  it('khởi tạo trạng thái loading và hàm refresh ở render đầu', () => {
    const html = renderToStaticMarkup(<Probe />);
    expect(html).toContain('data-status="loading"');
    expect(html).toContain('data-refresh="function"');
  });
});
