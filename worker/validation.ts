import { CURRENCY_CODES } from "../shared/currencies.ts";
import { z } from "zod";
import {
  CATEGORIES,
  FEED_MODES,
  FIRST_DATE,
  LAST_DATE,
  MAX_DAYS,
  PAYERS,
  REPORT_FROM,
  STATUSES,
} from "../shared/model.ts";

const date = z.iso
  .date()
  .refine((day) => day >= FIRST_DATE && day <= LAST_DATE, "Use a year from 2000 to 2099");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const text = (max: number) => z.string().trim().max(max);

const timeZone = z.string().refine((zone) => {
  try {
    return Boolean(new Intl.DateTimeFormat("en", { timeZone: zone }));
  } catch {
    return false;
  }
}, "Unknown time zone");

export const tripInput = z
  .object({
    title: text(120).refine((title) => title !== "", "Give the trip a title"),
    purpose: text(500),
    destination: text(200),
    lodging: text(300),
    notes: text(5000),
    startDate: date,
    endDate: date,
    startTime: time.nullable(),
    endTime: time.nullable(),
    timeZone,
  })
  .refine((trip) => (trip.startTime === null) === (trip.endTime === null), {
    path: ["endTime"],
    error: "Set both times, or neither",
  })
  .refine(
    (trip) =>
      trip.startDate < trip.endDate ||
      (trip.startDate === trip.endDate &&
        (trip.startTime === null || trip.endTime === null || trip.startTime < trip.endTime)),
    { path: ["endDate"], error: "The trip must end after it starts" },
  );

const amount = z
  .int()
  .min(0)
  .refine((value) => value <= 1e12, "The amount is too large");

export const expenseInput = z
  .object({
    date,
    category: z.enum(CATEGORIES),
    description: text(300),
    amount,
    vat: amount.nullable(),
    currency: z.enum(CURRENCY_CODES, { error: "Unknown currency" }),
    paidBy: z.enum(PAYERS),
  })
  .refine((expense) => (expense.vat ?? 0) <= expense.amount, {
    path: ["vat"],
    error: "VAT is more than the amount",
  });

export const feedInput = z.object({ mode: z.enum(FEED_MODES) });
export const statusInput = z.object({ status: z.enum(STATUSES) });
export const settingsInput = z.object({
  reportDays: z.int().min(1).max(MAX_DAYS).nullable(),
  reportFrom: z.enum(REPORT_FROM),
});

export const receiptCleanupInput = z.object({
  receiptDays: z.int().min(1).max(MAX_DAYS).nullable(),
});
