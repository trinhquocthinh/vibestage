import type { HealthResponseDto } from '@vibestage/contracts';
import { createApiClient } from '@web/shared/api/createApiClient.js';
import type { SystemHealthPort } from '../application/ports/systemHealthPort.js';

export function createHttpSystemHealthAdapter(baseUrl = ''): SystemHealthPort {
  const client = createApiClient(baseUrl);

  return {
    async fetchHealth(): Promise<HealthResponseDto> {
      const { data, error } = await client.GET('/api/v1/health');
      if (error || !data) {
        throw new Error('Failed to load /api/v1/health');
      }
      return data;
    },
  };
}
