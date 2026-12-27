import type { AsyncZippable } from "fflate";
import { decimalAmount, type TripDetail } from "../shared/model.ts";
import { api } from "./api.ts";
import { CATEGORY_LABELS, formatDates, formatTimes, PAYER_LABELS } from "./labels.ts";

const HEADINGS = [
  "Date",
  "Category",
  "Description",
  "Amount",
  "VAT",
  "Currency",
  "Payment",
  "Receipts",
];

/** Downloads a zip with a printable summary, the expenses as CSV, and every receipt. */
export async function exportTrip(trip: TripDetail): Promise<void> {
  const names = new Map(
    trip.receipts.map((receipt, index) => [
      receipt.id,
      `${String(index + 1).padStart(2, "0")}-${receipt.filename}`,
    ]),
  );
  const rows = trip.expenses.map((expense) => [
    expense.date,
    CATEGORY_LABELS[expense.category],
    expense.description,
    decimalAmount(expense.amount, expense.currency),
    expense.vat === null ? "" : decimalAmount(expense.vat, expense.currency),
    expense.currency,
    PAYER_LABELS[expense.paidBy],
    trip.receipts
      .filter((receipt) => receipt.expenseId === expense.id)
      .map((receipt) => names.get(receipt.id))
      .join(", "),
  ]);
  const encoder = new TextEncoder();
  const files: AsyncZippable = {
    "summary.html": encoder.encode(summary(trip, rows)),
    // The byte order mark makes Excel read the file as UTF-8.
    "expenses.csv": encoder.encode(`\uFEFF${[HEADINGS, ...rows].map(csvRow).join("\r\n")}\r\n`),
  };
  // Few visits export anything, so the zip code loads only when it is needed. It comes before the
  // receipts, because a page from before a new deployment can no longer load it.
  const { zip } = await import("fflate").catch((error: unknown) => {
    throw new Error("Could not start the export. Reload the page and try again.", { cause: error });
  });
  // A few at a time: a phone could run out of memory or connections with all at once.
  for (let start = 0; start < trip.receipts.length; start += 4) {
    await Promise.all(
      trip.receipts.slice(start, start + 4).map(async (receipt) => {
        files[`receipts/${names.get(receipt.id)}`] = new Uint8Array(
          await api.receipt(trip.id, receipt.id).catch((error: unknown) => {
            throw new Error(`Could not download ${receipt.filename}`, { cause: error });
          }),
        );
      }),
    );
  }
  const data = await new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    // Level 0 for every file: to compress a large one, fflate starts a worker from a blob: address,
    // which the Content-Security-Policy blocks.
    zip(files, { level: 0 }, (error, result) => (error ? reject(error) : resolve(result)));
  });
  download(new Blob([data], { type: "application/zip" }), `${trip.startDate} ${trip.title}.zip`);
}

export function csvRow(cells: string[]): string {
  return cells
    .map((cell) => {
      // A spreadsheet would run text that starts like a formula.
      const text = /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
      return `"${text.replaceAll('"', '""')}"`;
    })
    .join(",");
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

export function summary(trip: TripDetail, rows: string[][]): string {
  const facts = [
    ["Dates", formatDates(trip)],
    ["Times", formatTimes(trip) ?? ""],
    ["Destination", trip.destination],
    ["Purpose", trip.purpose],
    ["Lodging", trip.lodging],
    ["Notes", trip.notes],
  ].filter(([, value]) => value);
  const cells = (row: string[], tag: string) =>
    `<tr>${row.map((cell) => `<${tag}>${escapeHtml(cell)}</${tag}>`).join("")}</tr>`;
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>${escapeHtml(trip.title)}</title>
<style>
body { font: 14px/1.5 system-ui, sans-serif; margin: 2rem; }
dt { font-weight: 600; } dd { margin: 0 0 .5rem; white-space: pre-line; }
table { border-collapse: collapse; width: 100%; } th, td { border-bottom: 1px solid #ccc; padding: .4rem; text-align: left; }
</style>
<h1>${escapeHtml(trip.title)}</h1>
<dl>${facts.map(([name = "", value = ""]) => `<dt>${name}</dt><dd>${escapeHtml(value)}</dd>`).join("")}</dl>
<table>${cells(HEADINGS, "th")}${rows.map((row) => cells(row, "td")).join("")}</table>
</html>
`;
}

function download(file: Blob, name: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
