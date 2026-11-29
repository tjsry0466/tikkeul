import 'dotenv/config';
import path from 'node:path';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDb, Db } from './db';
import { DEFAULT_CATEGORIES } from './default-categories';
import { categories } from './schema';

export async function migrateAndSeed(db: Db): Promise<void> {
  await migrate(db, { migrationsFolder: path.join(__dirname, '../../drizzle') });
  await db.insert(categories).values(DEFAULT_CATEGORIES).onConflictDoNothing({ target: categories.name });
}

if (require.main === module) {
  const { db, close } = createDb(process.env.DATABASE_URL ?? '');
  migrateAndSeed(db)
    .then(() => console.log('migrated'))
    .finally(close);
}
