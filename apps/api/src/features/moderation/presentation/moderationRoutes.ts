import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import {
  AbuseReportDtoSchema,
  AdminAbuseReportListQuerySchema,
  AdminAbuseReportListResponseSchema,
  CreateAbuseReportBodySchema,
  ERROR_CODE,
  ErrorEnvelopeSchema,
  ResolveAbuseReportBodySchema,
} from '@vibestage/contracts';
import type { ApiBindings } from '@api/features/health/presentation/healthRoutes.js';
import { resolveQuotaSecret } from '@api/shared/env/resolveQuotaSecret.js';
import { AppError } from '@api/shared/errors/AppError.js';
import { listAdminAbuseReports } from '../application/listAdminAbuseReports.js';
import { resolveAbuseReport } from '../application/resolveAbuseReport.js';
import { submitAbuseReport } from '../application/submitAbuseReport.js';
import { createDrizzleModerationRepository } from '../infrastructure/drizzleModerationRepository.js';

const ERROR_RESPONSE = {
  description: 'Standard API error envelope',
  content: { 'application/json': { schema: ErrorEnvelopeSchema } },
};

const ReportIdParamSchema = z.object({
  reportId: z.string().trim().min(1).max(128),
});

const createAbuseReportRoute = createRoute({
  method: 'post',
  path: '/api/v1/abuse-reports',
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: CreateAbuseReportBodySchema } },
    },
  },
  responses: {
    201: {
      description: 'Created public abuse report in open status',
      content: { 'application/json': { schema: AbuseReportDtoSchema } },
    },
    400: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    404: ERROR_RESPONSE,
    429: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

const listAdminAbuseReportsRoute = createRoute({
  method: 'get',
  path: '/api/v1/admin/abuse-reports',
  request: { query: AdminAbuseReportListQuerySchema },
  responses: {
    200: {
      description: 'Admin moderation queue sorted by 24h SLA deadline',
      content: { 'application/json': { schema: AdminAbuseReportListResponseSchema } },
    },
    400: ERROR_RESPONSE,
    401: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

const resolveAdminAbuseReportRoute = createRoute({
  method: 'post',
  path: '/api/v1/admin/abuse-reports/{reportId}/resolve',
  request: {
    params: ReportIdParamSchema,
    body: {
      required: true,
      content: { 'application/json': { schema: ResolveAbuseReportBodySchema } },
    },
  },
  responses: {
    200: {
      description: 'Resolved abuse report with optional immediate target suspension',
      content: { 'application/json': { schema: AbuseReportDtoSchema } },
    },
    400: ERROR_RESPONSE,
    401: ERROR_RESPONSE,
    403: ERROR_RESPONSE,
    404: ERROR_RESPONSE,
    500: ERROR_RESPONSE,
  },
});

function requireVerifiedAdminEmail(c: {
  get: (key: 'admin') => { readonly email: string } | undefined;
}): string {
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

// Đăng ký bộ endpoint kiểm duyệt báo cáo vi phạm công khai & quản trị Admin (SPEC-013, SPEC-019).
export function registerModerationRoutes(app: OpenAPIHono<ApiBindings>): void {
  app.openapi(createAbuseReportRoute, async (c) => {
    const created = await submitAbuseReport(
      {
        cfConnectingIp: c.req.header('cf-connecting-ip'),
        environment: c.env.ENVIRONMENT,
        quotaSecret: resolveQuotaSecret(c.env),
        body: c.req.valid('json'),
      },
      { moderationRepository: createDrizzleModerationRepository(c.env.DB) },
    );
    return c.json(created, 201);
  });

  app.openapi(listAdminAbuseReportsRoute, async (c) => {
    requireVerifiedAdminEmail(c);
    const { status } = c.req.valid('query');
    const result = await listAdminAbuseReports(
      { status },
      { moderationRepository: createDrizzleModerationRepository(c.env.DB) },
    );
    return c.json(result, 200);
  });

  app.openapi(resolveAdminAbuseReportRoute, async (c) => {
    const adminEmail = requireVerifiedAdminEmail(c);
    const { reportId } = c.req.valid('param');
    const updated = await resolveAbuseReport(
      {
        reportId,
        adminEmail,
        body: c.req.valid('json'),
      },
      { moderationRepository: createDrizzleModerationRepository(c.env.DB) },
    );
    return c.json(updated, 200);
  });
}
