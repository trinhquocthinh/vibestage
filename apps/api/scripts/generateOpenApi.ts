import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApiApp } from '../src/app.js';

const app = createApiApp();
const doc = app.getOpenAPIDocument({
  openapi: '3.1.0',
  info: {
    title: 'VibeStage API',
    version: '0.1.0',
  },
});

const outPath = resolve(import.meta.dirname, '../../../packages/contracts/openapi.json');
writeFileSync(outPath, `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
console.log(`Generated OpenAPI document at ${outPath}`);
