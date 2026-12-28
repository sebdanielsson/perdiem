import { currencyDigits } from "./currencies.ts";

export const STATUSES = ["not_reported", "reported", "paid_out"] as const;
export type Status = (typeof STATUSES)[number];
export const STATUS_LABELS: Record<Status, string> = {
  not_reported: "Not reported",
  reported: "Reported",
  paid_out: "Paid out",
};

export const CATEGORIES = [
  "transport",
  "lodging",
  "meals",
  "local_travel",
  "parking",
  "entertainment",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const PAYERS = ["me", "company"] as const;
export type Payer = (typeof PAYERS)[number];

export const FEED_MODES = ["full", "away"] as const;
export type FeedMode = (typeof FEED_MODES)[number];

export const RECEIPT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/pdf",
] as const;
export type ReceiptType = (typeof RECEIPT_TYPES)[number];

export const MAX_RECEIPT_BYTES = 15 * 1024 * 1024;
// The calendar format has four digits for the year, and a year such as 0026 is a typing mistake.
export const FIRST_DATE = "2000-01-01";
export const LAST_DATE = "2099-12-31";

export const MAX_USER_BYTES = 1024 * 1024 * 1024;

export interface TripInput {
  title: string;
  purpose: string;
  destination: string;
  lodging: string;
  notes: string;
  /** YYYY-MM-DD, in `timeZone`. */
  startDate: string;
  endDate: string;
  /** HH:MM. Both are set, or neither: a trip without times is all-day. */
  startTime: string | null;
  endTime: string | null;
  timeZone: string;
}

export interface Trip extends TripInput {
  id: string;
  status: Status;
  /** Goes up with each change, so that calendars pick it up. */
  revision: number;
  updatedAt: number;
}

export interface ExpenseInput {
  date: string;
  category: Category;
  description: string;
  /** In the currency's minor unit, such as öre. */
  amount: number;
  vat: number | null;
  currency: string;
  paidBy: Payer;
}

export interface Expense extends ExpenseInput {
  id: string;
}

export interface Receipt {
  id: string;
  expenseId: string | null;
  filename: string;
  contentType: ReceiptType;
  size: number;
}

export interface Total {
  currency: string;
  paidBy: Payer;
  amount: number;
}

export interface TripSummary extends Trip {
  totals: Total[];
  receiptCount: number;
}

export interface TripDetail extends Trip {
  expenses: Expense[];
  receipts: Receipt[];
}

/** What the identity provider says about the user. */
export interface Identity {
  name: string;
  firstName: string;
}

export const REPORT_FROM = ["start", "end"] as const;
export type ReportFrom = (typeof REPORT_FROM)[number];

export interface Settings {
  /** Within how many days a trip's expenses must be reported, or null for no limit. */
  reportDays: number | null;
  /** Whether those days count from the trip's first or last day. */
  reportFrom: ReportFrom;
}

export interface Profile extends Identity, Settings {
  hasPicture: boolean;
}

export interface FeedStatus {
  enabled: boolean;
  mode: FeedMode;
  lastFetchedAt: number | null;
}

/** Reads "1 234,50" or "1234.5" as minor units, or null if it is not an amount. */
export function parseAmount(text: string, currency: string): number | null {
  const digits = currencyDigits(currency);
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(text.replace(/\s/g, ""));
  if (!match) return null;
  const [, whole = "", fraction = ""] = match;
  if (fraction.length > digits) return null;
  const amount = Number(whole + fraction.padEnd(digits, "0"));
  return Number.isSafeInteger(amount) ? amount : null;
}

/** The plain decimal number, such as "1234.50". */
export function decimalAmount(amount: number, currency: string): string {
  const digits = currencyDigits(currency);
  const text = String(amount).padStart(digits + 1, "0");
  return digits === 0 ? text : `${text.slice(0, -digits)}.${text.slice(-digits)}`;
}

export function formatAmount(amount: number, currency: string, locale?: string): string {
  const digits = currencyDigits(currency);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount / 10 ** digits);
}
