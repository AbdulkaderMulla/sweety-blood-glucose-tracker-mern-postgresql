import '../config.js';
import { readFile } from 'node:fs/promises';
import { pool } from './pool.js';

try {
  const schemaUrl = new URL('./schema.sql', import.meta.url);
  const schema = await readFile(schemaUrl, 'utf8');
  await pool.query(schema);
  console.log('Database schema is ready.');
} catch (error) {
  console.error('Could not set up database:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
