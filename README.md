# Smart Expense & Budget Splitter (WEB-16)

Personal and group expense manager built during the Zynvex Solutions internship (Batch 7).

**Author:** Muhammad Ahmed Mirza (ZYNVEX-CERT-3471)

## Module 1 features
- Sign up, log in and log out (Supabase Auth)
- Create, view, edit and delete groups and members
- Create, view, edit and delete personal and group expenses
- Payer, participants, amount, category, date and receipt note
- Row Level Security: each user sees only their own data

## Planned
- Category budgets and alerts
- Equal, exact and percentage splits with settlements
- Monthly summaries and recurring bill reminders
- CSV export

## Tech stack
HTML, CSS, Bootstrap 5, JavaScript, Supabase (PostgreSQL, Auth, RLS, RPC)

## How to run
1. Create a Supabase project.
2. Run `schema.sql` in the SQL Editor.
3. For local testing, turn off **Confirm email** under Authentication.
4. Put your Project URL and publishable key at the top of `app.js`.
5. Open `index.html` with the VS Code Live Server extension.
