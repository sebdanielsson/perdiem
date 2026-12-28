import { describe, expect, it } from "vitest";
import { CURRENCY_CODES } from "../shared/currencies.ts";
import { decimalAmount, formatAmount, parseAmount } from "../shared/model.ts";
import { addDays } from "../shared/dates.ts";
import { csvRow, summary } from "../src/export.ts";
import { formatBytes, receiptNotice, reportDeadline } from "../src/labels.ts";
import { cleanFilename, contentDisposition, detectType } from "../worker/receipts.ts";
import { trip as conference } from "./helpers.ts";

describe("amounts", () => {
  it("are read as people write them", () => {
    expect(parseAmount("1 234,50", "SEK")).toBe(123_450);
    expect(parseAmount("1234.5", "SEK")).toBe(123_450);
    expect(parseAmount("0,07", "EUR")).toBe(7);
    expect(parseAmount("1200", "JPY")).toBe(1200);
  });

  it("are refused when unclear", () => {
    for (const text of ["", "-5", "1,234.50", "1.234", "abc", "1,"]) {
      expect(parseAmount(text, "SEK"), text).toBeNull();
    }
    expect(parseAmount("12.5", "JPY")).toBeNull();
  });

  it("are written without rounding", () => {
    expect(decimalAmount(7, "SEK")).toBe("0.07");
    expect(decimalAmount(123_450, "SEK")).toBe("1234.50");
    expect(decimalAmount(1200, "JPY")).toBe("1200");
  });

  // Intl gives these currencies other decimals than ISO 4217, and differs between engines.
  it("use the decimals of ISO 4217", () => {
    expect(parseAmount("1234,50", "HUF")).toBe(123_450);
    expect(parseAmount("1.234", "IQD")).toBe(1234);
    expect(formatAmount(123_450, "HUF", "en")).toContain("1,234.50");
    expect(CURRENCY_CODES).toHaveLength(155);
  });
});

it.each([
  ["\xff\xd8\xff\xe0", "image/jpeg"],
  ["\x89PNG\r\n\x1a\n", "image/png"],
  ["RIFF\x24\0\0\0WEBPVP8 ", "image/webp"],
  ["RIFF\x24\0\0\0WAVEfmt ", null],
  ["%PDF-1.7", "application/pdf"],
  ["\0\0\0\x18ftypheic\0\0\0\0", "image/heic"],
  ["\0\0\0\x18ftypisom\0\0\0\0", null],
])("detects the type of %j", (header, type) => {
  expect(detectType(Uint8Array.from(header, (byte) => byte.charCodeAt(0)))).toBe(type);
});

it("keeps spreadsheets from running text as a formula", () => {
  expect(csvRow(["=1+1", 'say "hi"', "12.50"])).toBe(`"'=1+1","say ""hi""","12.50"`);
});

describe("the reporting deadline", () => {
  const trip = { startDate: "2027-02-08", endDate: "2027-02-10", status: "not_reported" } as const;

  const fromStart = { reportDays: 65, reportFrom: "start" } as const;

  it("counts from the first or the last day of the trip", () => {
    // From 8 February: 20 days left in February, 31 in March, 14 in April.
    expect(addDays(trip.startDate, 65)).toBe("2027-04-14");
    expect(reportDeadline(trip, fromStart, "2027-04-14")?.text).toContain("last day");
    expect(reportDeadline(trip, { ...fromStart, reportFrom: "end" }, "2027-04-16")?.text).toContain(
      "last day",
    );
  });

  it("becomes urgent, then overdue", () => {
    expect(reportDeadline(trip, fromStart, "2027-02-11")).toMatchObject({ urgent: false });
    expect(reportDeadline(trip, fromStart, "2027-03-31")).toMatchObject({ urgent: true });
    expect(reportDeadline(trip, fromStart, "2027-04-15")?.text).toContain("Should have been");
  });

  it("is silent when there is nothing to report", () => {
    expect(reportDeadline(trip, { ...fromStart, reportDays: null }, "2027-04-17")).toBeNull();
    expect(reportDeadline(trip, fromStart, "2027-02-07")).toBeNull();
    expect(reportDeadline({ ...trip, status: "reported" }, fromStart, "2027-04-17")).toBeNull();
  });
});

it("shortens long filenames without losing the extension or splitting a character", () => {
  const name = cleanFilename(`${"a".repeat(139)}🧾🧾🧾.pdf`);
  expect(name).toBe(`${"a".repeat(139)}🧾.pdf`);
  expect(contentDisposition(name)).toContain("%F0%9F%A7%BE.pdf");
});

it("escapes everything in the exported summary", () => {
  const markup = '<img src=x onerror="alert(1)">';
  const page = summary(
    {
      ...conference,
      title: markup,
      notes: markup,
      id: "1",
      status: "reported",
      revision: 0,
      updatedAt: 0,
      receiptsKeptUntil: null,
      receiptsDeletedOn: null,
      expenses: [],
      receipts: [],
    },
    [[markup]],
  );
  expect(page).not.toContain("<img");
  // The page title, the heading, the notes and the table cell.
  expect(page.match(/&#60;img src=x onerror=&#34;/g)).toHaveLength(4);
});

describe("the notice about receipts", () => {
  const paid = {
    endDate: "2026-01-10",
    status: "paid_out",
    receiptsKeptUntil: null,
    receiptsDeletedOn: null,
  } as const;
  const none = { receiptDays: null, maxReceiptDays: null };
  const year = { receiptDays: null, maxReceiptDays: 365 };

  it("tells when receipts will be deleted, or were", () => {
    const planned = receiptNotice({ ...paid, receiptsKeptUntil: "2027-02-01" }, true, year);
    expect(planned).toMatchObject({ urgent: true });
    expect(planned?.text).toContain("2027");
    const gone = { ...paid, receiptsDeletedOn: "2027-02-01" };
    expect(receiptNotice(gone, false, none)?.text).toMatch(/^Receipts were deleted on /);
    expect(receiptNotice(gone, true, none)).toBeNull();
  });

  it("tells when only the status keeps them", () => {
    const reported = { ...paid, status: "reported" } as const;
    expect(receiptNotice(reported, true, year, "2027-01-10")?.text).toContain("365 days");
    expect(receiptNotice(reported, true, year, "2027-01-09")).toBeNull();
    expect(receiptNotice(reported, false, year, "2027-01-10")).toBeNull();
    expect(receiptNotice(reported, true, none, "2027-01-10")).toBeNull();
  });
});

it("writes sizes in the nearest unit", () => {
  expect(formatBytes(0)).toMatch(/^0/);
  expect(formatBytes(1024 ** 3)).toMatch(/^1\D/);
});
