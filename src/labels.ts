import { addDays, daysBetween } from "../shared/dates.ts";
import {
  formatAmount,
  type Category,
  type Payer,
  type ReportFrom,
  type Settings,
  type Total,
  type Trip,
  type TripInput,
} from "../shared/model.ts";

export const CATEGORY_LABELS: Record<Category, string> = {
  transport: "Transport",
  lodging: "Lodging",
  meals: "Meals",
  local_travel: "Local travel",
  parking: "Parking",
  entertainment: "Entertainment",
  other: "Other",
};

export const PAYER_LABELS: Record<Payer, string> = { me: "Paid by me", company: "Company card" };

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export const REPORT_FROM_LABELS: Record<ReportFrom, string> = {
  start: "The first day of the trip",
  end: "The last day of the trip",
};

export function formatDates(trip: Pick<TripInput, "startDate" | "endDate">): string {
  return dateFormat.formatRange(new Date(trip.startDate), new Date(trip.endDate));
}

/** Null for an all-day trip. */
export function formatTimes(
  trip: Pick<TripInput, "startTime" | "endTime" | "timeZone">,
): string | null {
  return trip.startTime && trip.endTime
    ? `Leaves ${trip.startTime}, back ${trip.endTime} (${trip.timeZone.replaceAll("_", " ")})`
    : null;
}

/** Today where the user is: toISOString would give the date in UTC. */
export function today(): string {
  return new Intl.DateTimeFormat("sv-SE").format(new Date());
}

export interface Deadline {
  text: string;
  urgent: boolean;
}

/** When a trip that has begun must be reported, or null if nothing is left to do. */
export function reportDeadline(
  trip: Pick<Trip, "startDate" | "endDate" | "status">,
  { reportDays, reportFrom }: Settings,
  now = today(),
): Deadline | null {
  if (reportDays === null || trip.status !== "not_reported" || trip.startDate > now) return null;
  const deadline = addDays(reportFrom === "start" ? trip.startDate : trip.endDate, reportDays);
  const left = daysBetween(now, deadline);
  const date = dateFormat.format(new Date(deadline));
  if (left < 0) return { text: `Should have been reported by ${date}`, urgent: true };
  const days = left === 0 ? "last day" : left === 1 ? "1 day left" : `${left} days left`;
  return { text: `Report by ${date} (${days})`, urgent: left <= 14 };
}

/** The first letters of the first and last word of a name. */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  return [...new Set([words.at(0), words.at(-1)])]
    .map((word) => Array.from(word ?? "")[0]?.toUpperCase() ?? "")
    .join("");
}

export function sumByCurrency(totals: Total[]): string {
  const sums = new Map<string, number>();
  for (const { currency, amount } of totals) {
    sums.set(currency, (sums.get(currency) ?? 0) + amount);
  }
  return [...sums].map(([currency, amount]) => formatAmount(amount, currency)).join(" + ");
}
