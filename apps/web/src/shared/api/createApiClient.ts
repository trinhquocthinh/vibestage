import type { paths } from '@vibestage/contracts/openapi';
import createClient from 'openapi-fetch';

// Khởi tạo OpenAPI HTTP client dùng chung phía web kèm credentials: 'include' để gửi cookie vs_session.
export function createApiClient(baseUrl = '') {
  return createClient<paths>({
    baseUrl,
    credentials: 'include',
  });
}
