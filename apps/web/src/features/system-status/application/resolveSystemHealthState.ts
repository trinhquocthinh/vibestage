import { describeSystemHealth } from '../domain/describeSystemHealth.js';
import type { SystemHealthPort } from './ports/systemHealthPort.js';

export interface SystemHealthSnapshot {
  readonly status: 'loading' | 'ready' | 'error';
  readonly environment: string;
  readonly latencyLabel: string;
  readonly errorMessage: string | null;
}

export const INITIAL_SYSTEM_HEALTH_SNAPSHOT: SystemHealthSnapshot = {
  status: 'loading',
  environment: '—',
  latencyLabel: '0.0 ms',
  errorMessage: null,
};

async function resolveSystemHealthState(port: SystemHealthPort): Promise<SystemHealthSnapshot> {
  try {
    const dto = await port.fetchHealth();
    const summary = describeSystemHealth(dto.ok, dto.dbLatencyMs);
    return {
      status: summary.healthy ? 'ready' : 'error',
      environment: dto.environment,
      latencyLabel: summary.latencyLabel,
      errorMessage: null,
    };
  } catch (err: unknown) {
    return {
      status: 'error',
      environment: '—',
      latencyLabel: '0.0 ms',
      errorMessage: err instanceof Error ? err.message : 'Unable to reach VibeStage API',
    };
  }
}

export function bindSystemHealthEffect(
  port: SystemHealthPort,
  onSnapshot: (next: SystemHealthSnapshot) => void,
): () => void {
  let active = true;
  void resolveSystemHealthState(port).then((next) => {
    if (active) onSnapshot(next);
  });
  return () => {
    active = false;
  };
}
