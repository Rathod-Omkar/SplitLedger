# SplitLedger

SplitLedger is a full-stack expense-sharing application for tracking shared purchases, group balances, and settlements. It uses PostgreSQL integer paise for money calculations and records expenses and settlements as append-only ledger entries.

## Tech Stack

- PostgreSQL
- Node.js and Express
- React and Vite
- JWT authentication with an HTTP-only cookie
- Node.js built-in test runner

## Features

Implemented:

- User registration, login, logout, and current-user lookup
- Group creation and member listing
- Adding group members
- Expenses with exact integer-paise splits
- Group balances calculated from ledger entries
- Direct and simplified debt calculations
- Recording and listing settlements
- Adding accountless members to a group
- Append-only ledger entries, with a schema ready for reversals
- Idempotency keys for duplicate expense and settlement prevention

Planned:

- Member invitations and invite claiming
- Leaving or removing members
- Voiding expenses and settlements
- PWA installation and deployment
- Demo account

## Project Structure

```text
SplitLedger/
├── client/
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   └── features/
│   │       ├── auth/
│   │       ├── expenses/
│   │       ├── groups/
│   │       └── settlements/
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
└── server/
    ├── src/
    │   ├── db/
    │   ├── features/
    │   │   ├── auth/
    │   │   ├── expenses/
    │   │   ├── groups/
    │   │   └── settlements/
    │   ├── middleware/
    │   └── utils/
    ├── tests/
    ├── .env.example
    └── package.json
```

The server is grouped by feature. Each feature uses routes, controllers, services, and repositories to keep HTTP handling, business rules, and SQL separate.

## Database Schema

The PostgreSQL schema is in `server/src/db/schema.sql`.

Main tables:

| Table | Purpose |
| --- | --- |
| `users` | Registered accounts and password hashes |
| `groups` | Expense groups |
| `group_members` | Users or accountless members belonging to groups |
| `expenses` | Purchases and who paid |
| `expense_splits` | Each member's share of an expense |
| `settlements` | Direct payments between members |
| `ledger_entries` | Append-only balance changes |

Important rules:

- Money is stored as `BIGINT` paise; do not use floating-point values.
- Expense splits must add exactly to the expense total.
- Ledger updates and deletes are blocked by database triggers.
- Corrections must be represented as reversing ledger entries.
- Expenses and settlements are written with their splits or ledger entries in transactions.
- Service code ensures group balances add to zero.

## Prerequisites

- Node.js 20.19+ or 22.12+
- npm
- PostgreSQL

## Environment Setup

Create `server/.env` from the example file:

```bash
cd server
cp .env.example .env
```

Set at least:

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/split_expense
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/split_expense_test
JWT_SECRET=replace-with-a-long-random-secret
PORT=3001
NODE_ENV=development
```

Keep `.env` out of Git and use a separate test database.

## Database Setup

Create the application database, then run the schema once:

```bash
createdb -U postgres split_expense
psql -U postgres -d split_expense -f server/src/db/schema.sql
```

For tests, create a separate database:

```bash
createdb -U postgres split_expense_test
psql -U postgres -d split_expense_test -f server/src/db/schema.sql
```

When using the example PostgreSQL URL from `server/.env.example`, PostgreSQL must allow the `postgres` user to connect with password `postgres`.

## Install and Run

Install server dependencies:

```bash
cd server
npm install
npm run dev
```

The API starts at `http://localhost:3001`.

In another terminal, install and start the client:

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to the Express server.

## API Overview

All group and ledger operations require authentication.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create an account |
| `POST` | `/api/auth/login` | Log in |
| `POST` | `/api/auth/logout` | Log out |
| `GET` | `/api/auth/me` | Get the current user |
| `GET` | `/api/groups` | List accessible groups |
| `POST` | `/api/groups` | Create a group |
| `GET` | `/api/groups/:groupId` | Get group details |
| `POST` | `/api/groups/:groupId/members` | Add a member |
| `GET` | `/api/groups/:groupId/expenses` | List expenses |
| `POST` | `/api/groups/:groupId/expenses` | Add an expense |
| `GET` | `/api/groups/:groupId/balances` | Get member balances |
| `GET` | `/api/groups/:groupId/pairwise-debts` | Get direct debts |
| `GET` | `/api/groups/:groupId/simplified-debts` | Get simplified debts |
| `GET` | `/api/groups/:groupId/settlements` | List settlements |
| `POST` | `/api/groups/:groupId/settlements` | Record a settlement |

## Tests

From `server/`:

```bash
npm test
```

The test suite covers authentication, groups, expense splits, balances, settlements, pairwise debts, and simplified debts.

## Development Notes

- Use `npm run dev` in `server/` for automatic server restarts.
- Use `npm run dev` in `client/` for Vite hot reloading.
- Run `npm run build` in `client/` to create a production bundle.
