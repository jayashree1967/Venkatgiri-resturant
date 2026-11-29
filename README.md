# Venkatgiri Restaurant

A full-stack restaurant management and online ordering platform for Venkatgiri Restaurant.

## Features

- Restaurant website, menu, gallery, reviews, contact and reservations
- QR-based table ordering and cart management
- Real-time order updates and kitchen display workflow
- Admin and staff portals for restaurant operations
- Menu, inventory, table, customer, reservation and payment management
- Reporting and operational insights
- Optional Gemini-powered dish recommendations and operational insights
- PostgreSQL database with Drizzle ORM
- Firebase Authentication integration

## Tech Stack

- React 19, TypeScript and Vite
- Node.js, Express and WebSockets
- PostgreSQL, Drizzle ORM and Drizzle Kit
- Firebase Authentication
- Google Gemini API (optional features)

## Requirements

- Node.js 20 or newer
- npm
- PostgreSQL

## Local Setup

1. Clone the repository and enter the project directory:

   `git clone https://github.com/jayashree1967/Venkatgiri-resturant.git`

   `cd Venkatgiri-resturant`

2. Install dependencies:

   `npm install`

3. Create your local environment file:

   - Windows PowerShell: `Copy-Item .env.example .env`
   - macOS/Linux: `cp .env.example .env`

4. Update `.env` with your local PostgreSQL connection details and any integrations you intend to use. Do not commit this file.

5. Start the application:

   `npm run dev`

The Express server serves the application and API. Use the local URL printed in the terminal.

## Database

Configure `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD` and `SQL_DB_NAME` in `.env` for the application database connection.

For Drizzle Kit schema operations, also configure `SQL_ADMIN_USER` and `SQL_ADMIN_PASSWORD`. Review the schema and your database backup before applying schema changes.

## Production Build and Type Check

- `npm run build` — build the frontend
- `npm run lint` — run the TypeScript compiler check
- `npm start` — start the Express server (set `NODE_ENV=production` in the deployment environment)
- `GET /healthz` — database-backed health check for the hosting platform

## Environment and Security

- Keep API keys, passwords, OAuth credentials and payment secrets in environment variables.
- Never commit `.env`, service-account files, private keys or production credentials.
- Firebase web configuration values use the `VITE_FIREBASE_*` variables in `.env`. Restrict the Firebase API key and configure Firebase Authentication authorized domains and security rules in the Firebase console.
- Firebase Admin uses Application Default Credentials. For local development, set `GOOGLE_APPLICATION_CREDENTIALS` to the path of a service-account JSON file outside the repository; never commit that file.
- Razorpay order creation and server-side verification are implemented, but the customer-facing checkout widget is not yet integrated. Keep `ENABLE_LIVE_RAZORPAY_CHECKOUT=false` (the default); the app will not advertise or accept live online payments until that UI flow is implemented and tested. Use cashier settlement in the meantime.
- Demo payment simulation is available only outside production. It is disabled automatically when `NODE_ENV=production`, regardless of `ENABLE_DEMO_PAYMENTS`.
- Set `APP_URL` to the public application URL in production.

## Production Deployment Checklist

1. Use Node.js 20.19+ and install dependencies with the committed lockfile (`bun install --frozen-lockfile`).
2. Provision PostgreSQL and configure a dedicated application database user with only the required privileges.
3. Set `NODE_ENV=production`, `APP_URL`, all required database variables, Firebase web configuration, `FIREBASE_PROJECT_ID`, and server-side Firebase Application Default Credentials.
4. Keep `ENABLE_LIVE_RAZORPAY_CHECKOUT=false` until the Razorpay checkout widget, payment verification flow, webhook handling, and end-to-end payment tests are complete. Never enable demo payments in production.
5. Run `npm run lint` and `npm run build` before release, then start with `npm start`.
6. Configure HTTPS at the hosting platform, backups, database migrations, log retention, and uptime monitoring against `/healthz`.
7. Verify role permissions, customer ordering, QR table flows, reservations, refunds, payment reconciliation, and recovery from database/network failures in a staging environment.

## Project Structure

- `src/pages` — customer-facing pages
- `src/pages/admin` — restaurant administration
- `src/pages/staff` — staff operations
- `src/components` — reusable UI components
- `src/db` — database schema, connection and seed logic
- `src/lib` — external service integrations
- `src/middleware` — authentication and authorization
- `server.ts` — Express API and WebSocket server

## License

All rights reserved unless a separate license is added to this repository.
