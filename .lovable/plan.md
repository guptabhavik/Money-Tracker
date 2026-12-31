# Personal finance tracker

A private website, comfortable on a phone, where you sign in and track your expenses, income, budgets and investments in Indian Rupees.

## What you will be able to do

### Sign in
- Sign up and sign in with email and password; every other screen is behind sign-in.
- Everything you enter is saved online and visible only to you, on any device.

### Overview (home screen)
- This month at a glance: income, spending, savings (income minus spending) and total investment value.
- Spending by category chart for the selected month.
- Income versus spending trend for the last 6 months.
- Budget progress for each category, with a clear warning when a limit is crossed.
- Month switcher to look back at earlier months.

### Expenses
- Add, edit and delete an expense: amount, date, category, optional note.
- List grouped by day, filterable by month and category, with a search on notes.
- Starter categories (Food, Rent, Transport, Shopping, Bills, Health, Entertainment, Other) that you can rename, add to or remove.

### Income
- Add, edit and delete income entries: amount, date, source (Salary, Freelance, Interest, Other), optional note.
- Monthly total feeds the savings figure on the overview.

### Budgets
- Set a monthly limit per category.
- See spent, remaining and percentage used for the current month.

### Investments
- Add a holding: name, type (Stocks, Mutual funds, Fixed deposit, Gold, PPF/EPF, Crypto, Other), amount invested, current value, date started.
- Update the current value by hand whenever you like; each update is kept so you can see how the value changed over time.
- Gain or loss shown per holding in rupees and percent, plus portfolio totals.
- Chart of how the portfolio is split by type.

### Look and feel
- Calm, dark "ledger" style with one green accent for gains and a warm red for losses and overspending.
- Bottom tab bar on phones (Overview, Expenses, Income, Investments, More); side menu on larger screens.
- Amounts in Indian format, for example ₹1,25,000.

## Build order
1. Create the website and turn on Lovable Cloud for saved data and sign-in.
2. Sign-in and sign-up screens, with the rest of the site locked behind them.
3. Expenses and categories.
4. Income.
5. Budgets.
6. Investments and value history.
7. Overview screen with charts.
8. Check each flow in the running site on a phone-sized screen.

## Technical details
- Stack: TanStack Start web app scaffolded as a web_app artifact; Lovable Cloud for database and sign-in.
- Tables, each with a user_id column and row-level security limiting every operation to the owner:
  - categories (name, colour, kind)
  - expenses (amount, date, category_id, note)
  - income (amount, date, source, note)
  - budgets (category_id, monthly_limit; one per category)
  - holdings (name, type, invested_amount, current_value, started_on)
  - holding_values (holding_id, value, recorded_on) for value history
- Starter categories created on first sign-in.
- Calculations (savings, budget remaining, gain/loss and percent) live in small pure functions with unit tests.
- Charts with Recharts; currency formatting with Intl en-IN / INR.

## Optional ideas (not included)
- Recurring expenses added automatically each month.
- Live market prices for stocks and funds.
- Export to a spreadsheet.
- Choice of other currencies.
