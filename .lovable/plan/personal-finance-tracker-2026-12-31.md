# Personal finance tracker

A private website, comfortable on a phone, where you track your expenses, income, budgets and savings, in Indian Rupees by default.

## What you will be able to do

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
- Save a backup file of everything and restore it later, on this device or another one.

### Currency

- Pick the currency your amounts are shown in from a settings screen; Indian Rupee is the default.
- One currency applies to all amounts; changing it changes the symbol and number format, without converting the figures.

### Privacy and security

- The site is only a tracker: it never connects to a bank, never moves money and never asks for card or bank details.
- No sign-in, sign-up or log-in: the tracker opens straight to the overview.
- Everything you enter is saved only in the browser on your own device and is never sent anywhere, so nobody else can see it.
- Because of that, entries do not appear on your other devices and are lost if the browser's saved site data is cleared; the backup file covers both cases.
- No sharing, public pages or public links to your data.

### Look and feel

- Calm, dark "ledger" style with one green accent for savings and a warm red for overspending.
- Bottom tab bar on phones (Overview, Expenses, Income, Budgets, More); side menu on larger screens.
- Amounts in the format of the chosen currency, for example ₹1,25,000 for Indian Rupee.

## Build order

1. Create the website with on-device saving.
2. Expenses and categories.
3. Income.
4. Budgets.
5. Overview screen with charts.
6. Currency setting, spreadsheet export, and backup and restore.
7. Check each flow in the running site on a phone-sized screen, including that entries survive a reload and that no data leaves the device.

## Technical details

- Stack: TanStack Start web app scaffolded as a web_app artifact; no backend, no accounts and no Lovable Cloud.
- Data stored in the browser's IndexedDB behind one small storage module, in these collections:
  - categories (name, colour, kind)
  - expenses (amount, date, category_id, note)
  - income (amount, date, note)
  - budgets (category_id, monthly_limit; one per category)
  - settings (currency code)
- Starter categories created on first open.
- Security: no server-side storage and no network requests carrying user entries; no third-party analytics or trackers; inputs validated before saving; restore validates the backup file before replacing data.
- Export: CSV generated in the browser; backup and restore as a single JSON file.
- Calculations (savings, budget remaining and percent used) live in small pure functions with unit tests.
- Charts with Recharts; currency formatting with Intl.NumberFormat using the saved currency code, default INR with en-IN.

## Optional ideas (not included)

- Recurring expenses added automatically each month.
- A lock code on opening the tracker, for a shared phone or computer.
