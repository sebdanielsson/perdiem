import { STATUS_LABELS, type FeedMode, type Trip } from "../shared/model.ts";

const encoder = new TextEncoder();
// Keeps a byte order mark in the text, which decoders drop otherwise.
const decoder = new TextDecoder("utf-8", { ignoreBOM: true });

/** The trips as an iCalendar file (RFC 5545). Receipts and amounts stay in the app. */
export function calendar(trips: Trip[], appUrl: string, mode: FeedMode): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//perdiem//perdiem//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${mode === "away" ? "Away" : "Work trips"}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...trips.flatMap((trip) => event(trip, appUrl, mode)),
    "END:VCALENDAR",
  ];
  return lines.map((line) => `${fold(line)}\r\n`).join("");
}

function event(trip: Trip, appUrl: string, mode: FeedMode): string[] {
  const updated = utcStamp(new Date(trip.updatedAt));
  const lines = [
    "BEGIN:VEVENT",
    `UID:${trip.id}@perdiem`,
    `DTSTAMP:${updated}`,
    `LAST-MODIFIED:${updated}`,
    `SEQUENCE:${trip.revision}`,
    ...times(trip),
  ];
  if (mode === "away") {
    lines.push("SUMMARY:Away");
  } else {
    const link = `${appUrl}/trips/${trip.id}`;
    const description = [
      trip.purpose,
      trip.lodging && `Lodging: ${trip.lodging}`,
      trip.notes,
      `Status: ${STATUS_LABELS[trip.status]}`,
      link,
    ].filter(Boolean);
    lines.push(`SUMMARY:${escape(trip.title)}`);
    if (trip.destination) lines.push(`LOCATION:${escape(trip.destination)}`);
    lines.push(`DESCRIPTION:${escape(description.join("\n\n"))}`, `URL:${link}`);
  }
  lines.push("END:VEVENT");
  return lines;
}

function times(trip: Trip): string[] {
  if (trip.startTime === null || trip.endTime === null) {
    // An all-day event's end is the day after its last day.
    const end = new Date(`${trip.endDate}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    return [
      `DTSTART;VALUE=DATE:${trip.startDate.replaceAll("-", "")}`,
      `DTEND;VALUE=DATE:${end.toISOString().slice(0, 10).replaceAll("-", "")}`,
      "TRANSP:TRANSPARENT",
    ];
  }
  return [
    `DTSTART:${utcStamp(zonedTime(trip.startDate, trip.startTime, trip.timeZone))}`,
    `DTEND:${utcStamp(zonedTime(trip.endDate, trip.endTime, trip.timeZone))}`,
  ];
}

/** The instant when a clock in `timeZone` shows this date and time. */
export function zonedTime(date: string, time: string, timeZone: string): Date {
  const wall = Date.parse(`${date}T${time}:00Z`);
  // The offset depends on the instant, so the second round corrects a first
  // guess that landed on the other side of a daylight saving change.
  let instant = wall - offset(wall, timeZone);
  instant = wall - offset(instant, timeZone);
  return new Date(instant);
}

/** Formatters are slow to make, and a feed needs several for each trip. */
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

function offset(instant: number, timeZone: string): number {
  const parts = formatterFor(timeZone).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const local = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return local - instant;
}

function utcStamp(date: Date): string {
  return `${date.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
}

function escape(text: string): string {
  return (
    text
      .replace(/[\\;,]/g, (character) => `\\${character}`)
      .replace(/\r\n|\r|\n/g, "\\n")
      // A tab is the only control character that the format allows in text.
      .replace(/[^\P{Cc}\t]/gu, "")
  );
}

/** Lines are at most 75 bytes. Longer ones continue after a line break and a space. */
function fold(line: string): string {
  const bytes = encoder.encode(line);
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let start = 0;
  while (start < bytes.length) {
    // The space takes one byte of each line after the first.
    let end = Math.min(start + (start === 0 ? 75 : 74), bytes.length);
    // Bytes 10xxxxxx continue a character, which must stay whole.
    while (end < bytes.length && ((bytes[end] ?? 0) & 0xc0) === 0x80) end--;
    parts.push(decoder.decode(bytes.subarray(start, end)));
    start = end;
  }
  return parts.join("\r\n ");
}
