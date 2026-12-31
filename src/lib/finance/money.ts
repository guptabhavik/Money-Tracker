export const DEFAULT_CURRENCY = "INR";

export const CURRENCIES = [
  { code: "INR", label: "Indian Rupee (₹)", locale: "en-IN" },
  { code: "USD", label: "US Dollar ($)", locale: "en-US" },
  { code: "EUR", label: "Euro (€)", locale: "en-IE" },
  { code: "GBP", label: "British Pound (£)", locale: "en-GB" },
  { code: "AED", label: "UAE Dirham (AED)", locale: "en-AE" },
  { code: "SGD", label: "Singapore Dollar (S$)", locale: "en-SG" },
  { code: "AUD", label: "Australian Dollar (A$)", locale: "en-AU" },
  { code: "CAD", label: "Canadian Dollar (C$)", locale: "en-CA" },
  { code: "JPY", label: "Japanese Yen (¥)", locale: "en-US" },
] as const;

export function isCurrencyCode(code: unknown): code is string {
  return typeof code === "string" && CURRENCIES.some((c) => c.code === code);
}

/** Formats in the chosen currency's own style; it never converts the figure. */
export function formatMoney(amount: number, currency: string = DEFAULT_CURRENCY): string {
  const entry = CURRENCIES.find((c) => c.code === currency) ?? CURRENCIES[0];
  return new Intl.NumberFormat(entry.locale, {
    style: "currency",
    currency: entry.code,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
