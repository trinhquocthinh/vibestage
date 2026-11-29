import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema/index.js';

export function createDbClient(db: D1Database) {
  return drizzle(db, { schema });
}
