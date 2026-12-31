# Personal finance tracker

A private website, comfortable on a phone, where you sign in and track your expenses, income, budgets and savings, in Indian Rupees by default.

## What you will be able to do

### Sign in

- Two ways to sign in, and no others: Continue with Google, or email and password.
- Every other screen is behind sign-in.
- Everything you enter is saved online and visible only to you, on any device.

### Overview (home screen)

- This month at a glance: income, spending and savings (income minus spending).
- Spending by category chart for the selected month.
- Budget progress for each category, with a clear warning when a limit is crossed.
- Month switcher to look back at earlier months.

### Expenses

- Add, edit and delete an expense: amount, date, category, optional note.
- List grouped by day, filterable by month and category, with a search on notes.
- Starter categories (Food, Rent, Transport, Shopping, Bills, Health, Entertainment, Other) that you can rename, add to or remove.

### Income

- Add, edit and delete salary entries: amount, date, optional note. Salary is the only kind of income.
- Monthly total feeds the savings figure on the overview.

### Budgets

- Set a monthly limit per category.
- See spent, remaining and percentage used for the current month.

### Export

- Download your expenses and income as a spreadsheet file, for a month or for a date range you pick.

### Currency

- Pick the currency your amounts are shown in from a settings screen; Indian Rupee is the default.
- One currency applies to all amounts; changing it changes the symbol and number format, without converting the figures.

### Privacy and security

- The site is only a tracker: it never connects to a bank, never moves money and never asks for card or bank details.
- Nothing is visible without signing in, and your entries can be read or changed only by your own account.
- No sharing, public pages or public links to your data.

### Look and feel

- Calm, dark "ledger" style with one green accent for savings and a warm red for overspending.
- Bottom tab bar on phones (Overview, Expenses, Income, Budgets, More); side menu on larger screens.
- Amounts in the format of the chosen currency, for example ₹1,25,000 for Indian Rupee.

## Build order

1. Create the website and turn on Lovable Cloud for saved data and sign-in.
2. Sign-in and sign-up screens, with the rest of the site locked behind them.
3. Expenses and categories.
4. Income.
5. Budgets.
6. Overview screen with charts.
7. Currency setting and spreadsheet export.
8. Check each flow in the running site on a phone-sized screen, including that one account cannot see another's entries.

## Technical details

- Stack: TanStack Start web app scaffolded as a web_app artifact; Lovable Cloud for database and sign-in (Google and email/password providers only).
- Tables, each with a user_id column and row-level security limiting every operation to the owner:
  - categories (name, colour, kind)
  - expenses (amount, date, category_id, note)
  - income (amount, date, note)
  - budgets (category_id, monthly_limit; one per category)
  - settings (currency code; one row per user)
- Starter categories created on first sign-in.
- Security: row-level security on every table with owner-only policies for select, insert, update and delete; no anonymous access or public grants; all pages except sign-in sit behind the signed-in layout; inputs validated before saving.
- Export: CSV generated in the browser from the signed-in user's own rows.
- Calculations (savings, budget remaining and percent used) live in small pure functions with unit tests.
- Charts with Recharts; currency formatting with Intl.NumberFormat using the saved currency code, default INR with en-IN.

## Optional ideas (not included)

- Recurring expenses added automatically each month.
