import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import importPlugin from 'eslint-plugin-import';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import { defineConfig } from 'eslint/config';
import { configs as tsConfigs } from 'typescript-eslint';

const APPS = ['api', 'web'];
const feature = (app, layer) => `./apps/${app}/src/features/*/${layer}/**/*`;

// Clean Architecture (05-tech-spec §2.1): Presentation → Application → Domain; Infrastructure hiện thực Ports.
const layerZones = APPS.flatMap((app) => [
  {
    target: feature(app, 'domain'),
    from: [feature(app, 'application'), feature(app, 'infrastructure'), feature(app, 'presentation')],
    message: 'Domain là hạt nhân thuần, không được import tầng khác.',
  },
  {
    target: feature(app, 'application'),
    from: [feature(app, 'infrastructure'), feature(app, 'presentation')],
    message: 'Application chỉ phụ thuộc Domain và Ports; không import Infrastructure/Presentation.',
  },
  {
    target: feature(app, 'infrastructure'),
    from: [feature(app, 'presentation')],
    message: 'Infrastructure không được phụ thuộc Presentation.',
  },
  {
    target: feature(app, 'presentation'),
    from: [feature(app, 'domain')],
    message: 'Presentation phải gọi qua Application, không import trực tiếp Domain.',
  },
]);

const crossAppZones = [
  {
    target: './apps/api/**/*',
    from: './apps/web/**/*',
    message: 'Các app chỉ chia sẻ mã qua packages/contracts.',
  },
  {
    target: './apps/web/**/*',
    from: './apps/api/**/*',
    message: 'Các app chỉ chia sẻ mã qua packages/contracts.',
  },
  {
    target: './apps/web/src/features/*/presentation/components/**/*',
    from: './apps/web/src/features/*/presentation/pages/**/*',
    message: 'Component không được import Page container.',
  },
  {
    target: './apps/*/src/shared/{constants,utils}/**/*',
    from: './apps/*/src/features/**/*',
    message: 'shared/constants và shared/utils không được import features.',
  },
  {
    target: './packages/scene-engine/**/*',
    from: ['./apps/**/*'],
    message: 'scene-engine phải độc lập, không phụ thuộc apps/.',
  },
];

export default defineConfig(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/test-results/**',
      '**/.wrangler/**',
      '.yarn/**',
      'prototypes/**',
      '**/._*',
      '**/*.gen.ts',
      'apps/api/worker-configuration.d.ts',
      'apps/api/drizzle/**',
    ],
  },
  js.configs.recommended,
  tsConfigs.recommended,
  importPlugin.flatConfigs.recommended,
  importPlugin.flatConfigs.typescript,
  {
    languageOptions: { globals: { ...globals.node }, ecmaVersion: 'latest', sourceType: 'module' },
    settings: {
      'import/resolver': {
        typescript: {
          project: ['apps/api/tsconfig.json', 'apps/web/tsconfig.json', 'packages/*/tsconfig.json'],
          noWarnOnMultipleProjects: true,
        },
        node: true,
      },
    },
    rules: {
      'import/no-unresolved': ['error', { ignore: ['^cloudflare:'] }],
      'import/no-restricted-paths': ['error', { zones: [...layerZones, ...crossAppZones] }],
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 60, skipBlankLines: true, skipComments: true }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['apps/**/*.ts', 'apps/**/*.tsx', 'packages/**/*.ts'],
    ignores: [
      'apps/api/vitest.config.ts',
      'packages/*/src/**/*.test.ts',
      'apps/web/e2e/**/*.ts',
      'apps/web/playwright.config.ts',
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },
  {
    files: [
      'tooling/**/*.ts',
      'packages/*/src/**/*.test.ts',
      'apps/web/e2e/**/*.ts',
      'apps/web/playwright.config.ts',
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.tooling.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },
  {
    // Domain chỉ là TypeScript thuần: cấm mọi package bên ngoài (Drizzle, Hono, React, Zod...).
    files: ['apps/*/src/features/*/domain/**/*.{ts,tsx}'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!\\.{1,2}/|@api/|@web/)',
              message: 'Domain không được import package bên ngoài.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/scene-engine/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ['react', 'react-dom', 'hono'],
          patterns: [{ group: ['react/*', 'hono/*'], message: 'scene-engine không phụ thuộc React/Hono.' }],
        },
      ],
    },
  },
  {
    // Cấm TS enum và ép index.ts chỉ re-export (ngoại trừ entrypoint Worker apps/api/src/index.ts).
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSEnumDeclaration',
          message: 'Cấm dùng TypeScript enum; hãy dùng object `as const` + union type.',
        },
      ],
    },
  },
  {
    files: ['**/index.ts'],
    ignores: ['apps/api/src/index.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Program > :not(ExportAllDeclaration, ExportNamedDeclaration[source])',
          message: 'index.ts chỉ được phép re-export (export ... from).',
        },
      ],
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx', '**/*.itest.ts'],
    rules: { 'max-lines-per-function': 'off' },
  },
  prettier,
);
