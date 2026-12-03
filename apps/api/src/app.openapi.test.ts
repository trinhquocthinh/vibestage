import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApiApp } from './app.js';

const FORBIDDEN_SOCIAL_PATH_SEGMENTS = [
  '/feed',
  '/newsfeed',
  '/comments',
  '/messages',
  '/chat',
  '/follow',
  '/likes',
  '/notifications',
  '/discover',
] as const;

const FORBIDDEN_IDENTITY_PROPERTY_PATTERNS = [
  /^cccd$/iu,
  /^cmnd$/iu,
  /national[_-]?id/iu,
  /citizen[_-]?id/iu,
  /identity[_-]?card/iu,
  /passport[_-]?number/iu,
  /id[_-]?card[_-]?number/iu,
  /government[_-]?id/iu,
  /^ssn$/iu,
] as const;

function collectAllPropertyNames(node: unknown, out: Set<string>): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectAllPropertyNames(item, out);
    return;
  }
  const record = node as Record<string, unknown>;
  if (record.properties && typeof record.properties === 'object' && !Array.isArray(record.properties)) {
    for (const key of Object.keys(record.properties as Record<string, unknown>)) {
      out.add(key);
    }
  }
  if (typeof record.in === 'string' && typeof record.name === 'string') {
    out.add(record.name);
  }
  for (const val of Object.values(record)) {
    collectAllPropertyNames(val, out);
  }
}

function assertOpenApiCompliance(doc: { readonly paths?: Record<string, unknown> }) {
  const paths = Object.keys(doc.paths ?? {});
  expect(paths.length).toBeGreaterThan(0);

  // BR-036: 0 route mạng xã hội hai chiều (feed, comment, chat, follow, like, discover...).
  for (const path of paths) {
    const lower = path.toLowerCase();
    for (const forbidden of FORBIDDEN_SOCIAL_PATH_SEGMENTS) {
      expect(lower, `Path ${path} vi phạm BR-036 (${forbidden})`).not.toContain(forbidden);
    }
  }

  // BR-042: 0 trường thu thập CCCD / CMND / giấy tờ tùy thân trong toàn bộ schema OpenAPI.
  const propertyNames = new Set<string>();
  collectAllPropertyNames(doc, propertyNames);
  expect(propertyNames.size).toBeGreaterThan(0);
  for (const prop of propertyNames) {
    for (const pattern of FORBIDDEN_IDENTITY_PROPERTY_PATTERNS) {
      expect(pattern.test(prop), `Schema property "${prop}" vi phạm BR-042`).toBe(false);
    }
  }

  // Xác nhận GET /api/v1/auth/session có khai báo trường proIntentRecorded trong OpenAPI:
  expect(propertyNames.has('proIntentRecorded')).toBe(true);
}

describe('OpenAPI Legal & Scope Compliance (TC-050, BR-036, BR-042)', () => {
  it('xác nhận OpenAPI động từ createApiApp() và packages/contracts/openapi.json đạt 0 route mạng xã hội & 0 trường CCCD', () => {
    const app = createApiApp();
    const liveDoc = app.getOpenAPIDocument({
      openapi: '3.1.0',
      info: { title: 'VibeStage API', version: '1.0.0' },
    }) as { readonly paths?: Record<string, unknown> };
    assertOpenApiCompliance(liveDoc);

    const staticPath = resolve(import.meta.dirname, '../../../packages/contracts/openapi.json');
    const staticDoc = JSON.parse(readFileSync(staticPath, 'utf8')) as {
      readonly paths?: Record<string, unknown>;
    };
    assertOpenApiCompliance(staticDoc);
  });

  it('bộ rà quét TC-050 phát hiện cả tên tham số nhạy cảm trong OpenAPI parameters (query/path/header)', () => {
    const props = new Set<string>();
    collectAllPropertyNames(
      {
        paths: {
          '/api/v1/demo': {
            get: {
              parameters: [
                { in: 'query', name: 'cccd' },
                { in: 'header', name: 'national_id' },
              ],
            },
          },
        },
      },
      props,
    );
    expect(props.has('cccd')).toBe(true);
    expect(props.has('national_id')).toBe(true);
  });
});
