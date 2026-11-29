import { resolve } from 'node:path';
import { createDatabase } from './db/client.js';
import { seedDemo } from './seed.js';

const dbPath = process.env.DB_PATH ?? resolve(process.cwd(), '../../data/octo.db');
const handle = createDatabase(dbPath);

try {
  const result = seedDemo(handle.db);
  console.log(
    `Seeded ${result.itemsSeeded} demo entries across ${result.projectsCreated} new projects in ${dbPath}`,
  );
} finally {
  handle.close();
}
