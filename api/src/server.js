import './config.js';
import { createApp } from './app.js';
import { pool } from './db/pool.js';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('JWT_SECRET must be set to at least 32 characters. Copy .env.example to .env and update it.');
  process.exit(1);
}

const port = Number(process.env.PORT || 4000);
const app = createApp();
const server = app.listen(port, () => console.log(`Sweety API listening on http://localhost:${port}`));

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
