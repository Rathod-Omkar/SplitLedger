# SplitLedger

SplitLedger is a full-stack expense-sharing application for groups. It tracks shared
expenses, exact paise-based balances, settlements, and simplified debts using
PostgreSQL and an append-only ledger.

## Features

- Email/password registration and login
- Google sign-in with account linking
- Profile name and password updates
- JWT authentication stored in an HTTP-only cookie
- Group creation, deletion, and member management
- Accountless group members identified by display name
- Expenses with exact integer-paise splits
- Expense editing and deletion through reversing ledger entries
- Direct balances and pairwise debt calculations
- Simplified debt calculations
- Settlement recording and history
- Idempotency keys for expense and settlement writes
- Admin, member, and group-access authorization checks

PWA installation and a demo account are not implemented yet.

## Tech Stack

| Area | Technology |
| --- | --- |
| Database | PostgreSQL |
| API | Node.js, Express |
| Frontend | React, Vite, React Router |
| Authentication | JWT cookies, Firebase Admin/Google sign-in |
| Tests | Node.js built-in test runner |

## Project Structure

```text
SplitLedger/
├── client/
│   ├── src/
│   │   ├── api/                 # Shared API request helper
│   │   ├── components/          # Shared React components
│   │   └── features/            # auth, groups, expenses, settlements
│   ├── .env.example
│   ├── package.json
│   ├── vercel.json
│   └── vite.config.js
└── server/
    ├── src/
    │   ├── db/                  # Schema, migrations, and PostgreSQL pool
    │   ├── features/            # Feature routes, controllers, services, repositories
    │   ├── middleware/          # Authentication and error handling
    │   └── utils/               # Money helpers
    ├── tests/
    ├── .env.example
    └── package.json
```

The server separates HTTP routes, business rules, and database queries within each
feature. The client follows the same feature grouping and keeps API calls in feature
folders.

## Database Schema

The SQL schema is at `server/src/db/schema.sql`. Existing databases should also apply
the files in `server/src/db/migrations/`.

| Table | Purpose |
| --- | --- |
| `users` | Password or Google-linked accounts |
| `groups` | Expense groups |
| `group_members` | Registered or accountless members |
| `expenses` | Purchases and the member who paid |
| `expense_splits` | Each member's exact share |
| `settlements` | Payments from one member to another |
| `ledger_entries` | Append-only balance changes |

Important rules:

- Store money as `BIGINT` paise (`100` paise = `Rs 1`).
- Never calculate or persist money using floating-point values.
- Expense splits must add exactly to `total_paise`.
- Ledger rows cannot be updated or deleted; corrections use reversing entries.
- Expenses and settlements, including ledger changes, are written in transactions.
- Group rows are locked for balance-changing operations.
- Balances in one group must add to zero.

## Prerequisites

- Node.js and npm
- PostgreSQL
- A Firebase project for Google sign-in

## Environment Setup

Create the server environment file:

```bash
cd server
cp .env.example .env
```

Configure `server/.env`:

```env
PORT=3001
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/split_expense
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/split_expense_test
JWT_SECRET=replace-with-a-long-random-secret
FIREBASE_PROJECT_ID=your-firebase-project-id
NODE_ENV=development
```

Firebase Admin also needs credentials available to the server process, such as
`GOOGLE_APPLICATION_CREDENTIALS` for a service-account JSON file, or the hosting
provider's application credentials.

Create the client environment file:

```bash
cd ../client
cp .env.example .env
```

```env
VITE_FIREBASE_API_KEY=your-firebase-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-firebase-project-id
VITE_FIREBASE_APP_ID=your-firebase-app-id
```

Do not commit `.env` files or credentials.

## Database Setup

Create the application and test databases:

```bash
createdb -U postgres split_expense
createdb -U postgres split_expense_test
psql -U postgres -d split_expense -f server/src/db/schema.sql
psql -U postgres -d split_expense_test -f server/src/db/schema.sql
```

For an existing database, run each migration once in filename order:

```bash
psql -U postgres -d split_expense -f server/src/db/migrations/001_allow_group_delete_ledger.sql
psql -U postgres -d split_expense -f server/src/db/migrations/002_google_auth.sql
```

## Install and Run

Start the API:

```bash
cd server
npm install
npm run dev
```

The API runs at `http://localhost:3001`. For production-style startup, use:

```bash
npm start
```

In another terminal, start the React app:

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to the Express server.

## API Overview

All endpoints except registration, login, Google login, logout, and health are
authenticated with the HTTP-only JWT cookie.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | API health check |
| `POST` | `/api/auth/register` | Register with email and password |
| `POST` | `/api/auth/login` | Log in with email and password |
| `POST` | `/api/auth/google` | Log in or link with Google |
| `POST` | `/api/auth/logout` | Clear the authentication cookie |
| `GET` | `/api/auth/me` | Get the current user |
| `PATCH` | `/api/auth/profile` | Update the display name |
| `PUT` | `/api/auth/password` | Change the password |
| `GET` | `/api/groups` | List accessible groups |
| `POST` | `/api/groups` | Create a group |
| `GET` | `/api/groups/:groupId` | Get group details |
| `DELETE` | `/api/groups/:groupId` | Delete a group |
| `POST` | `/api/groups/:groupId/members` | Add a member |
| `DELETE` | `/api/groups/:groupId/members/:memberId` | Remove a member |
| `GET` | `/api/groups/:groupId/expenses` | List expenses |
| `POST` | `/api/groups/:groupId/expenses` | Add an expense |
| `PUT` | `/api/groups/:groupId/expenses/:expenseId` | Edit an expense |
| `DELETE` | `/api/groups/:groupId/expenses/:expenseId` | Delete/void an expense |
| `GET` | `/api/groups/:groupId/balances` | Get member balances |
| `GET` | `/api/groups/:groupId/pairwise-debts` | Get direct debtor-creditor debts |
| `GET` | `/api/groups/:groupId/simplified-debts` | Get simplified debts |
| `GET` | `/api/groups/:groupId/settlements` | List settlements |
| `POST` | `/api/groups/:groupId/settlements` | Record a settlement |

## Tests

Create the test database and apply `server/src/db/schema.sql`, then run:

```bash
cd server
npm test
```

The suite covers authentication, Google account linking, permissions, groups,
expenses, exact splits, ledger balances, settlements, pairwise debts, and simplified
debts.

## Production Build

Build the client:

```bash
cd client
npm run build
npm run preview
```

`client/vercel.json` configures a single-page app and proxies `/api/*` requests to the
configured Render API. Update the destination URL before using it with another backend.
