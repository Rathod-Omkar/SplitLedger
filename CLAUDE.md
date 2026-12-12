# Expense Splitter with Ledger

## Context
I'm a fresher building this for my resume. I know SQL well. My goal is to understand, explain and modify every part myself, so teaching matters as much as working code.

## Stack
PostgreSQL, Express, React, Node. One responsive, installable PWA for phone and PC.

## Features, in build order
1. Sign up and log in
2. Create groups and add members
3. Add expenses with splits
4. Balances from the ledger
5. Settle up
6. Simplify debts
7. PWA install and deployment with a demo account

Charts, budgets and personal finance tracking come only after these work.

## Architecture
- Separate `client/` and `server/` folders.
- Server is grouped by feature (auth, groups, expenses, settlements), each with routes, controller, service and repository files.
- Client is grouped by feature too, with shared components and API calls kept separate.
- Keep it simple. Add no extra layers or libraries without explaining why.

## Data model
`users`, `groups`, `group_members`, `expenses`, `expense_splits`, `settlements`, `ledger_entries` (plus `member_invites` for claiming accountless members)

## Money and security rules
- Store money as `BIGINT` integer paise, never floating point.
- Splits must add up exactly to the expense total.
- Ledger entries are never edited or deleted. Correct them with reversing entries.
- Write each expense, its splits and its ledger entries in one transaction. Do the same for settlements and their ledger entries.
- All balances in a group must sum to zero.
- Use idempotency keys to prevent duplicate expenses and settlements.
- Lock the group row (`SELECT ... FOR UPDATE`) in transactions that add expenses or settlements, void them, or remove members.
- Check on the server that users can access only their own groups. People without an account can't view or edit anything.
- The last admin in a group can't leave or be removed.
- Invite claiming must happen atomically in one transaction.
- Use parameterized queries, hash passwords and invite tokens, and keep secrets out of Git.

## How to work with me
- First show the folder structure and database schema, and wait for my approval.
- I write the SQL schema and balance queries first. Review them instead of writing them for me.
- Build one small feature at a time, with tests for money and permission logic.
- Before coding, explain the plan. After coding, trace the request from the button click to the database and back.
- Then ask me 2-3 questions to check my understanding, and wait for my answers.
- Suggest one small change for me to make myself, then remind me to commit.
- If my idea is bad, say so and explain why.
