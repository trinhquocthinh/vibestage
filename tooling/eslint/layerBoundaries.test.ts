import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const eslint = new ESLint({ cwd: repoRoot });

async function ruleIdsFor(relativePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: `${repoRoot}/${relativePath}` });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'fatal');
}

describe('Luật cô lập tầng Clean Architecture', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    await ruleIdsFor('apps/api/src/shared/errors/AppError.ts', 'export const warm = 1;\n');
    await ruleIdsFor(
      'apps/web/src/features/system-status/domain/describeSystemHealth.ts',
      'export const warmWeb = 1;\n',
    );
  }, 90_000);

  it('chặn domain import infrastructure qua alias @api', async () => {
    const ids = await ruleIdsFor(
      'apps/api/src/features/health/domain/evaluateHealth.ts',
      "export { createD1HealthProbe } from '@api/features/health/infrastructure/d1HealthProbe.js';\n",
    );
    expect(ids).toContain('import/no-restricted-paths');
  });

  it('chặn presentation import trực tiếp domain qua alias @web', async () => {
    const ids = await ruleIdsFor(
      'apps/web/src/features/system-status/presentation/pages/SystemStatusPage/SystemStatusPage.tsx',
      "export { describeSystemHealth } from '@web/features/system-status/domain/describeSystemHealth.js';\n",
    );
    expect(ids).toContain('import/no-restricted-paths');
  });

  it('chặn application import infrastructure qua alias @web', async () => {
    const ids = await ruleIdsFor(
      'apps/web/src/features/system-status/application/useSystemHealth.ts',
      "export { createHttpSystemHealthAdapter } from '@web/features/system-status/infrastructure/httpSystemHealthAdapter.js';\n",
    );
    expect(ids).toContain('import/no-restricted-paths');
  });

  it('chặn domain import package bên ngoài', async () => {
    const ids = await ruleIdsFor(
      'apps/api/src/features/health/domain/evaluateHealth.ts',
      "import { z } from 'zod';\nexport const schema = z.string();\n",
    );
    expect(ids).toContain('no-restricted-imports');
  });

  it('chặn packages/scene-engine import React', async () => {
    const ids = await ruleIdsFor(
      'packages/scene-engine/src/webgl/clampFrameDelta.ts',
      "import { useState } from 'react';\nexport const fn = useState;\n",
    );
    expect(ids).toContain('no-restricted-imports');
  });

  it('cho phép application import domain qua alias @web', async () => {
    const ids = await ruleIdsFor(
      'apps/web/src/features/system-status/application/useSystemHealth.ts',
      "export { describeSystemHealth } from '@web/features/system-status/domain/describeSystemHealth.js';\n",
    );
    expect(ids).toEqual([]);
  });
});

describe('Luật kích thước, Promise và vai trò tệp', { timeout: 60_000 }, () => {
  it('chặn index.ts chứa logic', async () => {
    const ids = await ruleIdsFor('packages/contracts/src/index.ts', 'export const answer = 42;\n');
    expect(ids).toContain('no-restricted-syntax');
  });

  it('chặn tệp vượt 250 dòng code', async () => {
    const code = Array.from({ length: 251 }, (_, i) => `export const value${i} = ${i};`).join('\n');
    const ids = await ruleIdsFor('apps/api/src/shared/errors/AppError.ts', `${code}\n`);
    expect(ids).toContain('max-lines');
  });

  it('chặn hàm vượt 60 dòng', async () => {
    const body = Array.from({ length: 61 }, (_, i) => `  const value${i} = ${i};`).join('\n');
    const ids = await ruleIdsFor(
      'apps/api/src/shared/errors/AppError.ts',
      `export function bigFn(): void {\n${body}\n}\n`,
    );
    expect(ids).toContain('max-lines-per-function');
  });

  it('chặn promise trôi nổi không await', async () => {
    const ids = await ruleIdsFor(
      'apps/api/src/shared/errors/AppError.ts',
      'export function leak(): void {\n  Promise.resolve(1);\n}\n',
    );
    expect(ids).toContain('@typescript-eslint/no-floating-promises');
  });
});
