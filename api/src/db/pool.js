import pg from 'pg';

const { Pool, types } = pg;

// Keep PostgreSQL DATE values as calendar strings instead of JS Dates, whose
// timezone conversion can shift a reading to the previous day in JSON.
types.setTypeParser(1082, (date) => date);

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error.message);
});
