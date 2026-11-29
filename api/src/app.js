import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from './db/pool.js';
import { requireAuth } from './middleware/auth.js';
import { HttpError } from './lib/errors.js';
import { dateInTimeZone, isValidDateString, SLOT_LABELS, summarizeReadings, validateReading } from './lib/validation.js';

export function createApp({ db = pool } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
  app.use(express.json({ limit: '20kb' }));

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false });
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

  app.post('/api/auth/register', authLimiter, async (req, res, next) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (name.length < 2 || name.length > 80) throw new HttpError(400, 'Name must be between 2 and 80 characters.', 'VALIDATION_ERROR');
      if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) throw new HttpError(400, 'Please enter a valid email address.', 'VALIDATION_ERROR');
      if (password.length < 8 || password.length > 72) throw new HttpError(400, 'Password must be between 8 and 72 characters.', 'VALIDATION_ERROR');

      const passwordHash = await bcrypt.hash(password, 12);
      const { rows: [user] } = await db.query(
        'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
        [name, email, passwordHash],
      );
      return res.status(201).json({ user, token: makeToken(user) });
    } catch (error) {
      if (error.code === '23505') return next(new HttpError(409, 'An account with this email already exists.', 'EMAIL_EXISTS'));
      return next(error);
    }
  });

  app.post('/api/auth/login', authLimiter, async (req, res, next) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!email || !password) throw new HttpError(400, 'Enter your email and password.', 'VALIDATION_ERROR');
      const { rows: [user] } = await db.query('SELECT id, name, email, password_hash FROM users WHERE email = $1', [email]);
      if (!user || !(await bcrypt.compare(password, user.password_hash))) {
        throw new HttpError(401, 'Email or password is incorrect.', 'INVALID_CREDENTIALS');
      }
      const publicUser = { id: user.id, name: user.name, email: user.email };
      return res.json({ user: publicUser, token: makeToken(publicUser) });
    } catch (error) {
      return next(error);
    }
  });

  app.get('/api/auth/me', requireAuth, async (req, res, next) => {
    try {
      const { rows: [user] } = await db.query('SELECT id, name, email FROM users WHERE id = $1', [req.user.id]);
      if (!user) throw new HttpError(401, 'Your account is no longer available.', 'INVALID_USER');
      return res.json({ user });
    } catch (error) { return next(error); }
  });

  app.get('/api/readings', requireAuth, async (req, res, next) => {
    try {
      const page = parsePositiveInteger(req.query.page, 1, 100000);
      const limit = parsePositiveInteger(req.query.limit, 50, 100);
      if (!page || !limit) throw new HttpError(400, 'Page must be positive and limit must be between 1 and 100.', 'VALIDATION_ERROR');
      const { from, to } = req.query;
      if ((from && !isValidDateString(from)) || (to && !isValidDateString(to))) {
        throw new HttpError(400, 'Please use dates in YYYY-MM-DD format.', 'VALIDATION_ERROR');
      }
      if (from && to && from > to) throw new HttpError(400, 'Start date must be on or before end date.', 'VALIDATION_ERROR');

      const conditions = ['user_id = $1'];
      const params = [req.user.id];
      if (from) { params.push(from); conditions.push(`reading_date >= $${params.length}`); }
      if (to) { params.push(to); conditions.push(`reading_date <= $${params.length}`); }
      const where = conditions.join(' AND ');
      const countResult = await db.query(`SELECT COUNT(*)::int AS total FROM readings WHERE ${where}`, params);
      const total = countResult.rows[0].total;
      params.push(limit, (page - 1) * limit);
      const { rows } = await db.query(
        `SELECT id, reading_date AS date, slot, value, created_at, updated_at
         FROM readings WHERE ${where}
         ORDER BY reading_date DESC, CASE slot WHEN 'morning' THEN 1 WHEN 'after_breakfast' THEN 2 WHEN 'after_lunch' THEN 3 ELSE 4 END
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      return res.json({ items: rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
    } catch (error) { return next(error); }
  });

  app.post('/api/readings', requireAuth, async (req, res, next) => {
    try {
      const errors = validateReading(req.body);
      if (errors.length) throw new HttpError(400, errors[0], 'VALIDATION_ERROR');
      const { date, slot, value } = req.body;
      const count = await db.query('SELECT COUNT(*)::int AS total FROM readings WHERE user_id = $1 AND reading_date = $2', [req.user.id, date]);
      if (count.rows[0].total >= 4) throw new HttpError(409, 'You can add only 4 readings per day.', 'DAILY_LIMIT');
      const { rows: [reading] } = await db.query(
        'INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4) RETURNING id, reading_date AS date, slot, value',
        [req.user.id, date, slot, Number(value)],
      );
      return res.status(201).json({ reading });
    } catch (error) {
      if (error.code === '23505') return next(duplicateSlotError(req.body?.slot));
      if (error.code === '23514') return next(new HttpError(400, 'Please choose a valid slot and a value from 40 to 600 mg/dl.', 'VALIDATION_ERROR'));
      return next(error);
    }
  });

  app.put('/api/readings/:id', requireAuth, async (req, res, next) => {
    try {
      const id = parsePositiveInteger(req.params.id, 1, Number.MAX_SAFE_INTEGER);
      if (!id) throw new HttpError(400, 'Invalid reading ID.', 'VALIDATION_ERROR');
      const errors = validateReading(req.body);
      if (errors.length) throw new HttpError(400, errors[0], 'VALIDATION_ERROR');
      const { date, slot, value } = req.body;
      const ownerResult = await db.query('SELECT id FROM readings WHERE id = $1 AND user_id = $2', [id, req.user.id]);
      if (!ownerResult.rows[0]) throw new HttpError(404, 'Reading not found.', 'NOT_FOUND');
      const count = await db.query('SELECT COUNT(*)::int AS total FROM readings WHERE user_id = $1 AND reading_date = $2 AND id <> $3', [req.user.id, date, id]);
      if (count.rows[0].total >= 4) throw new HttpError(409, 'You can add only 4 readings per day.', 'DAILY_LIMIT');
      const { rows: [reading] } = await db.query(
        `UPDATE readings SET reading_date = $1, slot = $2, value = $3, updated_at = NOW()
         WHERE id = $4 AND user_id = $5
         RETURNING id, reading_date AS date, slot, value`,
        [date, slot, Number(value), id, req.user.id],
      );
      return res.json({ reading });
    } catch (error) {
      if (error.code === '23505') return next(duplicateSlotError(req.body?.slot));
      if (error.code === '23514') return next(new HttpError(400, 'Please choose a valid slot and a value from 40 to 600 mg/dl.', 'VALIDATION_ERROR'));
      return next(error);
    }
  });

  app.delete('/api/readings/:id', requireAuth, async (req, res, next) => {
    try {
      const id = parsePositiveInteger(req.params.id, 1, Number.MAX_SAFE_INTEGER);
      if (!id) throw new HttpError(400, 'Invalid reading ID.', 'VALIDATION_ERROR');
      const result = await db.query('DELETE FROM readings WHERE id = $1 AND user_id = $2 RETURNING id', [id, req.user.id]);
      if (!result.rows[0]) throw new HttpError(404, 'Reading not found.', 'NOT_FOUND');
      return res.status(204).end();
    } catch (error) { return next(error); }
  });

  app.get('/api/reports', requireAuth, async (req, res, next) => {
    try {
      const date = req.query.date || dateInTimeZone();
      if (!isValidDateString(date)) throw new HttpError(400, 'Please use a date in YYYY-MM-DD format.', 'VALIDATION_ERROR');
      const [year, month, day] = date.split('-').map(Number);
      const selectedMonthStart = `${year}-${String(month).padStart(2, '0')}-01`;
      const previousMonthEnd = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
      const previousMonthStart = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);

      const [dailyResult, mtdResult, previousResult] = await Promise.all([
        db.query(
          `SELECT id, reading_date AS date, slot, value FROM readings
           WHERE user_id = $1 AND reading_date = $2
           ORDER BY CASE slot WHEN 'morning' THEN 1 WHEN 'after_breakfast' THEN 2 WHEN 'after_lunch' THEN 3 ELSE 4 END`,
          [req.user.id, date],
        ),
        db.query('SELECT value FROM readings WHERE user_id = $1 AND reading_date >= $2 AND reading_date <= $3', [req.user.id, selectedMonthStart, date]),
        db.query('SELECT value FROM readings WHERE user_id = $1 AND reading_date >= $2 AND reading_date <= $3', [req.user.id, previousMonthStart, previousMonthEnd]),
      ]);

      const daily = dailyResult.rows;
      const previousLabel = new Date(Date.UTC(year, month - 2, 1)).toLocaleString('en', { month: 'long', timeZone: 'UTC' });
      return res.json({
        date,
        reports: {
          daily: { label: new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }), ...summarizeReadings(daily) },
          monthToDate: { from: selectedMonthStart, to: date, ...summarizeReadings(mtdResult.rows) },
          previousMonth: { from: previousMonthStart, to: previousMonthEnd, month: previousLabel, ...summarizeReadings(previousResult.rows) },
        },
        readings: daily,
      });
    } catch (error) { return next(error); }
  });

  app.use((_req, _res, next) => next(new HttpError(404, 'That page could not be found.', 'NOT_FOUND')));
  app.use((error, _req, res, _next) => {
    if (error instanceof SyntaxError && 'body' in error) {
      return res.status(400).json({ error: { message: 'Please send valid JSON.', code: 'INVALID_JSON' } });
    }
    const status = error.status || 500;
    if (status >= 500) console.error('API error:', error.message);
    return res.status(status).json({
      error: {
        message: status >= 500 ? 'Something went wrong. Please try again.' : error.message,
        code: error.code || 'INTERNAL_ERROR',
      },
    });
  });

  return app;

  function makeToken(user) {
    return jwt.sign({ name: user.name, email: user.email }, process.env.JWT_SECRET, { subject: String(user.id), expiresIn: '7d' });
  }
}

function parsePositiveInteger(value, fallback, max) {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(String(value))) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= max ? parsed : null;
}

function duplicateSlotError(slot) {
  const label = SLOT_LABELS[slot] || 'selected slot';
  const article = /^[aeiou]/i.test(label) ? 'an' : 'a';
  return new HttpError(409, `You already have ${article} ${label} reading for this date.`, 'DUPLICATE_SLOT');
}
