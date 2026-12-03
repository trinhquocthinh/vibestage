import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import {
  AdminAuditLogListQuerySchema,
  AdminAuditLogListResponseSchema,
  AdminQuotaPolicyListResponseSchema,
  AdminReasonBodySchema,
  AdminWeeklyMetricsQuerySchema,
  AdminWeeklyMetricsResponseSchema,
  ERROR_CODE,
  ErrorEnvelopeSchema,
  QuotaPolicyPlanSchema,
  QuotaPolicySnapshotSchema,
  RevokeHandleResponseSchema,
  SuspendAccountResponseSchema,
  UpdateQuotaPolicyBodySchema,
} from '@vibestage/contracts';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { getAdminWeeklyMetrics } from '../application/getAdminWeeklyMetrics.js';
import { listAdminAuditLogs } from '../application/listAdminAuditLogs.js';
import { listAdminQuotaPolicies } from '../application/listAdminQuotaPolicies.js';
import { revokeStageHandle } from '../application/revokeStageHandle.js';
import { suspendUserAccount } from '../application/suspendUserAccount.js';
import { updateAdminQuotaPolicy } from '../application/updateAdminQuotaPolicy.js';
import { createDrizzleAdminOpsRepository } from '../infrastructure/drizzleAdminOpsRepository.js';
import { createDrizzleWeeklyMetricsRepository } from '../infrastructure/drizzleWeeklyMetricsRepository.js';

const ERR_RES = {
  description: 'Standard API error envelope',
  content: { 'application/json': { schema: ErrorEnvelopeSchema } },
};

const listQuotaPoliciesRoute = createRoute({
  method: 'get',
  path: '/api/v1/admin/quota-policies',
  responses: {
    200: {
      description: 'Soft quota policy thresholds for guest, free, and pro plans',
      content: { 'application/json': { schema: AdminQuotaPolicyListResponseSchema } },
    },
    401: ERR_RES,
    403: ERR_RES,
    500: ERR_RES,
  },
});

const updateQuotaPolicyRoute = createRoute({
  method: 'patch',
  path: '/api/v1/admin/quota-policies/{plan}',
  request: {
    params: z.object({ plan: QuotaPolicyPlanSchema }),
    body: { required: true, content: { 'application/json': { schema: UpdateQuotaPolicyBodySchema } } },
  },
  responses: {
    200: {
      description: 'Updated quota policy snapshot taking effect immediately',
      content: { 'application/json': { schema: QuotaPolicySnapshotSchema } },
    },
    400: ERR_RES,
    401: ERR_RES,
    403: ERR_RES,
    404: ERR_RES,
    500: ERR_RES,
  },
});

const suspendUserAccountRoute = createRoute({
  method: 'post',
  path: '/api/v1/admin/users/{userId}/suspend',
  request: {
    params: z.object({ userId: z.string().trim().min(1).max(128) }),
    body: { required: true, content: { 'application/json': { schema: AdminReasonBodySchema } } },
  },
  responses: {
    200: {
      description: 'Suspended user account, revoked all sessions, and blocked OAuth identities',
      content: { 'application/json': { schema: SuspendAccountResponseSchema } },
    },
    400: ERR_RES,
    401: ERR_RES,
    403: ERR_RES,
    404: ERR_RES,
    500: ERR_RES,
  },
});

const revokeStageHandleRoute = createRoute({
  method: 'post',
  path: '/api/v1/admin/stage-profiles/{profileId}/revoke-handle',
  request: {
    params: z.object({ profileId: z.string().trim().min(1).max(128) }),
    body: { required: true, content: { 'application/json': { schema: AdminReasonBodySchema } } },
  },
  responses: {
    200: {
      description: 'Revoked infringing handle and reassigned a temporary revoked-* handle',
      content: { 'application/json': { schema: RevokeHandleResponseSchema } },
    },
    400: ERR_RES,
    401: ERR_RES,
    403: ERR_RES,
    404: ERR_RES,
    500: ERR_RES,
  },
});

const weeklyMetricsRoute = createRoute({
  method: 'get',
  path: '/api/v1/admin/metrics/weekly',
  request: { query: AdminWeeklyMetricsQuerySchema },
  responses: {
    200: {
      description: 'Weekly UTC product funnel metrics (60s activation, viral signups, Pro intent)',
      content: { 'application/json': { schema: AdminWeeklyMetricsResponseSchema } },
    },
    400: ERR_RES,
    401: ERR_RES,
    403: ERR_RES,
    500: ERR_RES,
  },
});

const auditLogsRoute = createRoute({
  method: 'get',
  path: '/api/v1/admin/audit-logs',
  request: { query: AdminAuditLogListQuerySchema },
  responses: {
    200: {
      description: 'Recent immutable administrator audit log records',
      content: { 'application/json': { schema: AdminAuditLogListResponseSchema } },
    },
    400: ERR_RES,
    401: ERR_RES,
    403: ERR_RES,
    500: ERR_RES,
  },
});

function requireAdminEmail(c: { get: (key: 'admin') => { readonly email: string } | undefined }): string {
  const admin = c.get('admin');
  if (!admin) {
    throw new AppError(
      ERROR_CODE.ERR_ACCESS_JWT_INVALID,
      401,
      'Administrator access token is missing or invalid.',
    );
  }
  return admin.email;
}

// Đăng ký nhóm endpoint quản trị mở rộng S9 dưới /api/v1/admin/* (được bảo vệ bởi adminAuth + no-store).
export function registerAdminOpsRoutes(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(listQuotaPoliciesRoute, async (c) => {
    requireAdminEmail(c);
    return c.json(
      await listAdminQuotaPolicies({ adminOpsRepository: createDrizzleAdminOpsRepository(c.env.DB) }),
      200,
    );
  });

  app.openapi(updateQuotaPolicyRoute, async (c) => {
    const adminEmail = requireAdminEmail(c);
    const { plan } = c.req.valid('param');
    const updated = await updateAdminQuotaPolicy(
      { plan, adminEmail, body: c.req.valid('json') },
      { adminOpsRepository: createDrizzleAdminOpsRepository(c.env.DB) },
    );
    return c.json(updated, 200);
  });

  app.openapi(suspendUserAccountRoute, async (c) => {
    const adminEmail = requireAdminEmail(c);
    const { userId } = c.req.valid('param');
    const result = await suspendUserAccount(
      { userId, adminEmail, body: c.req.valid('json') },
      { adminOpsRepository: createDrizzleAdminOpsRepository(c.env.DB) },
    );
    return c.json(result, 200);
  });

  app.openapi(revokeStageHandleRoute, async (c) => {
    const adminEmail = requireAdminEmail(c);
    const { profileId } = c.req.valid('param');
    const result = await revokeStageHandle(
      { profileId, adminEmail, body: c.req.valid('json') },
      { adminOpsRepository: createDrizzleAdminOpsRepository(c.env.DB) },
    );
    return c.json(result, 200);
  });

  app.openapi(weeklyMetricsRoute, async (c) => {
    requireAdminEmail(c);
    const { weeks } = c.req.valid('query');
    const result = await getAdminWeeklyMetrics(
      { weeks },
      { weeklyMetricsRepository: createDrizzleWeeklyMetricsRepository(c.env.DB) },
    );
    return c.json(result, 200);
  });

  app.openapi(auditLogsRoute, async (c) => {
    requireAdminEmail(c);
    const { limit } = c.req.valid('query');
    const result = await listAdminAuditLogs(
      { limit },
      { adminOpsRepository: createDrizzleAdminOpsRepository(c.env.DB) },
    );
    return c.json(result, 200);
  });
}
