import { resolveQuotaSecret } from '../env/resolveQuotaSecret.js';
import { resolveOptionalActor, type OptionalActor } from './resolveOptionalActor.js';

interface OptionalQuotaRequestContext {
  readonly cookieHeader: string | undefined;
  readonly actor: OptionalActor;
  readonly quotaSecret: string;
}

// Giải mã danh tính tùy chọn (guest/member) và khóa bí mật hạn mức dùng chung giữa các route công khai.
export async function resolveOptionalQuotaRequestContext(c: {
  req: { header: (name: string) => string | undefined };
  env: { DB: D1Database; ENVIRONMENT: string; SERVER_QUOTA_SALT?: string };
}): Promise<OptionalQuotaRequestContext> {
  const cookieHeader = c.req.header('cookie');
  const actor = await resolveOptionalActor(c.env.DB, cookieHeader);
  const quotaSecret = resolveQuotaSecret(c.env);
  return { cookieHeader, actor, quotaSecret };
}
