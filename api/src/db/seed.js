import '../config.js';
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';
import { SLOTS, dateInTimeZone } from '../lib/validation.js';

const demoName = process.env.DEMO_NAME || 'Sweety Demo';
const demoEmail = (process.env.DEMO_EMAIL || 'demo@sweety.local').trim().toLowerCase();
const demoPassword = process.env.DEMO_PASSWORD || 'Glucose123!';

try {
  const passwordHash = await bcrypt.hash(demoPassword, 12);
  const { rows: [user] } = await pool.query(
    `INSERT INTO users (name, email, password_hash)
     VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash
     RETURNING id`,
    [demoName, demoEmail, passwordHash],
  );

  await pool.query('DELETE FROM readings WHERE user_id = $1', [user.id]);
  const today = dateInTimeZone();
  const values = [108, 146, 132, 119];
  for (let index = 0; index < SLOTS.length; index += 1) {
    await pool.query(
      'INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4)',
      [user.id, today, SLOTS[index].id, values[index]],
    );
  }

  const previousDays = [1, 2, 3, 4, 5, 6, 7];
  for (const dayOffset of previousDays) {
    const date = new Date(`${today}T12:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() - dayOffset);
    const dateString = date.toISOString().slice(0, 10);
    const value = 100 + ((dayOffset * 13) % 85);
    await pool.query(
      'INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4)',
      [user.id, dateString, SLOTS[dayOffset % 4].id, value],
    );
  }
  console.log(`Demo account ready: ${demoEmail}`);
} catch (error) {
  console.error('Could not seed database:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
