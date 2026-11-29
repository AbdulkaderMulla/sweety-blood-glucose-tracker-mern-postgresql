# Sweety — Blood Glucose Tracker

Sweety is a small, private glucose log with daily, month-to-date, and previous-month reports. It uses React and Vite for the browser app, Node.js and Express for the API, and PostgreSQL for storage.

## What’s included

- Email and password registration and login. Passwords are stored as bcrypt hashes; API access uses a signed, seven-day JWT.
- Create, edit, and delete readings. Each account can have one reading in each of the four time slots per date.
- Server-side validation for whole-number values from 40 to 600 mg/dl, valid dates, future dates, unique slots, and the four-reading daily limit.
- Daily, month-to-date, and previous-calendar-month summaries with count, high, low, and one-decimal average. The daily view includes the slot-by-slot readings and an empty state.
- Pagination on `GET /api/readings` and a small trend chart on the dashboard.
- Docker Compose for a local PostgreSQL 16 database, plus a demo seed script.

## Requirements

- Node.js 20 or later and npm 10 or later
- Docker Desktop (or another Docker Compose implementation), or an existing PostgreSQL database

## Run locally

From the project root:

1. Install dependencies:

   ```sh
   npm install
   ```

2. Create your local environment file and start PostgreSQL:

   ```sh
   cp .env.example .env
   docker compose up -d db
   ```

   The checked-in example values are for local development only. Choose a random `JWT_SECRET` of at least 32 characters before using the app outside your machine. Set `APP_TIME_ZONE` to an IANA zone such as `Asia/Kolkata` if you want future-date validation to follow that local calendar. The default is UTC. `VITE_API_URL` can stay blank locally; Vite then uses its `/api` development proxy. Set it to the API’s public base URL when building the frontend for separate production hosting.

3. Create the tables and load the demo account with sample readings:

   ```sh
   npm run db:setup
   npm run db:seed
   ```

   The seed account defaults to `demo@sweety.local` / `Glucose123!`. Override `DEMO_NAME`, `DEMO_EMAIL`, and `DEMO_PASSWORD` in `.env` to use different demo credentials. Running the seed again resets the sample readings for that demo account.

4. Start the API and React app in separate development processes:

   ```sh
   npm run dev
   ```

   Open [http://localhost:5173](http://localhost:5173). The browser app proxies `/api` calls to the API on port 4000.

Stop the local database with `docker compose down`. To also delete its persisted database volume, use `docker compose down -v`.

## Tests and production build

Run the API validation and route tests with:

```sh
npm test
```

These tests use a small database stub and do not require PostgreSQL. They cover value/date validation, summary calculations, user scoping, authentication, and daily-limit errors. For a production frontend bundle:

```sh
npm run build
```

The resulting static files are in `web/dist`. Host those files on a static web server and set `VITE_API_URL` to the API’s public base URL when building. Run the API with `npm start`. Configure `CLIENT_ORIGIN` to the deployed frontend origin and set `DATABASE_URL` and a strong `JWT_SECRET` in the server environment. For managed PostgreSQL, use the provider’s TLS connection URL/options.

## API overview

All protected endpoints use `Authorization: Bearer <token>`.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create an account (`name`, `email`, `password`) |
| `POST` | `/api/auth/login` | Log in (`email`, `password`) |
| `GET` | `/api/auth/me` | Return the signed-in user |
| `GET` | `/api/readings?page=1&limit=20&from=YYYY-MM-DD&to=YYYY-MM-DD` | List the user’s readings |
| `POST` | `/api/readings` | Add a reading (`date`, `slot`, `value`) |
| `PUT` | `/api/readings/:id` | Edit an owned reading |
| `DELETE` | `/api/readings/:id` | Delete an owned reading |
| `GET` | `/api/reports?date=YYYY-MM-DD` | Daily, month-to-date, and previous-month reports |
| `GET` | `/api/health` | API health check |

`slot` is one of `morning`, `after_breakfast`, `after_lunch`, or `after_dinner`. Successful list responses include `{ items, pagination }`; errors use `{ error: { message, code } }`.

## Screenshots

The `outputs/screenshots/` folder contains browser captures of the sign-in screen, populated dashboard, and reading form using the seeded demo account against the Express API and local PostgreSQL database.

## Notes and assumptions

- A reading stores a calendar date, one of the four named slots, and a glucose value; it does not store a separate clock time. The slot list itself limits each date to four possible readings.
- The previous-month report means the whole previous calendar month relative to the selected report date. Changing the selected report date changes all report periods.
- `APP_TIME_ZONE` defines what “today” means for server-side future-date checks. Readings are stored as PostgreSQL `DATE` values, so they do not shift across time zones.
- This is a tracking tool, not a source of medical guidance or alerts. Targets vary by person and should be discussed with a clinician.
- With more time, I would add account recovery, a PostgreSQL-backed integration test run in CI, and optional clinician sharing with explicit patient consent. I would also deploy a real demo and record a short walkthrough.

## Security notes

Passwords are bcrypt-hashed and SQL uses bound parameters. Reading queries are always scoped to the authenticated user, and database constraints enforce the slot and value ranges. The sample `.env` values are only for local development; never deploy them. This starter keeps JWTs in browser local storage, so a production deployment should add a stricter content-security policy and consider an HTTP-only cookie session.
