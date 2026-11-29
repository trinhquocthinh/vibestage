import type { HealthResponseDto } from '@vibestage/contracts';
import { evaluateHealth } from '../domain/evaluateHealth.js';
import type { HealthProbePort } from './ports/healthProbePort.js';

export async function checkHealth(environment: string, probe: HealthProbePort): Promise<HealthResponseDto> {
  const latencyMs = await probe.pingMs();
  return evaluateHealth(latencyMs, environment);
}
