import { useCallback, useState } from "react";
import {
  formatAmount,
  STATUSES,
  STATUS_LABELS,
  type Expense,
  type ExpenseInput,
  type Receipt,
  type TripDetail,
} from "../../shared/model.ts";
import { api } from "../api.ts";
import { DeadlineText, ErrorText, Link } from "../components.tsx";
import { exportTrip } from "../export.ts";
import { navigate, useAction, useLoad, useTitle } from "../hooks.ts";
import { CATEGORY_LABELS, formatDates, PAYER_LABELS, sumByCurrency, today } from "../labels.ts";
import { ExpenseForm } from "./ExpenseForm.tsx";
import { emptyTrip, TripForm } from "./TripForm.tsx";

export function NewTrip() {
  useTitle("New trip");
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">New trip</h1>
      <TripForm
        initial={emptyTrip()}
        onSave={async (trip) => navigate(`/trips/${(await api.createTrip(trip)).id}`)}
        onCancel={() => navigate("/")}
      />
    </>
  );
}

export function Trip({ id }: { id: string }) {
  const { data: trip, error, reload } = useLoad(useCallback(async () => api.trip(id), [id]));
  const [editing, setEditing] = useState(false);
  useTitle(trip?.title);
  if (!trip) return <ErrorText>{error?.message}</ErrorText>;
  if (editing) {
    return (
      <>
        <h1 className="mb-6 text-2xl font-semibold tracking-tight">Edit trip</h1>
        <TripForm
          initial={trip}
          onSave={async (input) => {
            await api.updateTrip(id, input);
            await reload();
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      </>
    );
  }
  return (
    <div className="space-y-8">
      <ErrorText>{error?.message}</ErrorText>
      <Overview trip={trip} onEdit={() => setEditing(true)} />
      <Reporting trip={trip} reload={reload} />
      <Expenses trip={trip} reload={reload} />
      <LooseReceipts trip={trip} reload={reload} />
      <Actions trip={trip} />
    </div>
  );
}

function Overview({ trip, onEdit }: { trip: TripDetail; onEdit: () => void }) {
  const times =
    trip.startTime && trip.endTime
      ? `Leaves ${trip.startTime}, back ${trip.endTime} (${trip.timeZone.replaceAll("_", " ")})`
      : null;
  const facts = [
    ["Purpose", trip.purpose],
    ["Lodging", trip.lodging],
    ["Notes", trip.notes],
  ].filter(([, value]) => value);
  return (
    <section>
      <Link href="/" className="text-muted text-sm">
        ← All trips
      </Link>
      <div className="mt-3 flex items-start justify-between gap-3">
        <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">{trip.title}</h1>
        <button type="button" className="button shrink-0" onClick={onEdit}>
          Edit
        </button>
      </div>
      <p className="text-muted mt-1">
        {[formatDates(trip), trip.destination].filter(Boolean).join(" · ")}
      </p>
      {times && <p className="text-muted text-sm">{times}</p>}
      {facts.length > 0 && (
        <dl className="mt-4 space-y-3">
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt className="text-muted text-sm">{name}</dt>
              <dd className="break-words whitespace-pre-line">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

interface SectionProps {
  trip: TripDetail;
  reload: () => Promise<void>;
}

function Reporting({ trip, reload }: SectionProps) {
  const { busy, error, run } = useAction();
  return (
    // Disabling it while saving would drop keyboard focus. `run` ignores changes meanwhile.
    <fieldset aria-busy={busy}>
      <legend className="text-lg font-semibold">Expense report</legend>
      <div className="border-line bg-card mt-2 grid grid-cols-3 overflow-hidden rounded-md border">
        {STATUSES.map((status) => (
          <label
            key={status}
            className="has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-accent flex min-h-11 cursor-pointer items-center justify-center text-sm font-medium has-focus-visible:outline-2 has-focus-visible:-outline-offset-4"
          >
            <input
              type="radio"
              name="status"
              className="sr-only"
              checked={trip.status === status}
              onChange={() => run(async () => api.setStatus(trip.id, status).then(reload))}
            />
            {STATUS_LABELS[status]}
          </label>
        ))}
      </div>
      <DeadlineText trip={trip} />
      <ErrorText>{error}</ErrorText>
    </fieldset>
  );
}

/** Tries every file, and returns what went wrong for each one that failed. */
async function uploadAll(trip: string, files: File[], expense: string | null): Promise<string[]> {
  const failures: string[] = [];
  for (const file of files) {
    await api.uploadReceipt(trip, file, expense).catch((problem: unknown) => {
      failures.push(`${file.name}: ${problem instanceof Error ? problem.message : "failed"}`);
    });
  }
  return failures;
}

function Expenses({ trip, reload }: SectionProps) {
  const [open, setOpen] = useState<"new" | Expense | null>(null);
  const [uploading, setUploading] = useState(false);
  const { busy, error, run } = useAction();
  const lastCurrency = trip.expenses.at(-1)?.currency ?? "SEK";
  const now = today();
  const duringTrip = now >= trip.startDate && now <= trip.endDate;

  const save = async (id: string | null, input: ExpenseInput, files: File[]) => {
    let expenseId = id;
    if (expenseId) await api.updateExpense(trip.id, expenseId, input);
    else expenseId = (await api.createExpense(trip.id, input)).id;
    // The expense is saved by now, so close the form even if a receipt fails: saving
    // again would add the expense twice.
    setOpen(null);
    // The uploads can take a while, so show the expense first.
    if (files.length > 0) await reload();
    setUploading(files.length > 0);
    const failures = await uploadAll(trip.id, files, expenseId);
    setUploading(false);
    await reload();
    run(async () => {
      if (failures.length > 0) {
        throw new Error(`Saved, but without these receipts. ${failures.join(". ")}`);
      }
    });
  };

  const form = (expense: Expense | null) => (
    <ExpenseForm
      initial={expense}
      defaults={{ date: duringTrip ? now : trip.startDate, currency: lastCurrency }}
      onSave={async (input, files) => save(expense?.id ?? null, input, files)}
      onCancel={() => setOpen(null)}
    />
  );

  return (
    <section>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Expenses</h2>
          <p className="text-muted text-sm tabular-nums">
            {sumByCurrency(trip.expenses) || "Nothing yet"}
          </p>
        </div>
        {open !== "new" && (
          <button type="button" className="button button-primary" onClick={() => setOpen("new")}>
            Add expense
          </button>
        )}
      </div>
      <output className="text-muted block text-sm">{uploading && "Uploading receipts…"}</output>
      <ErrorText>{error}</ErrorText>
      {open === "new" && form(null)}
      <ul className="divide-line divide-y">
        {trip.expenses.map((expense) =>
          open !== null && open !== "new" && open.id === expense.id ? (
            <li key={expense.id} className="py-3">
              {form(expense)}
            </li>
          ) : (
            <li key={expense.id} className="py-3">
              <div className="flex justify-between gap-3">
                <p className="min-w-0 font-medium break-words">
                  {expense.description || CATEGORY_LABELS[expense.category]}
                </p>
                <p className="shrink-0 font-medium tabular-nums">
                  {formatAmount(expense.amount, expense.currency)}
                </p>
              </div>
              <p className="text-muted text-sm">
                {expense.date} · {CATEGORY_LABELS[expense.category]} ·{" "}
                {PAYER_LABELS[expense.paidBy]}
              </p>
              <ReceiptList
                trip={trip}
                receipts={trip.receipts.filter((receipt) => receipt.expenseId === expense.id)}
                reload={reload}
              />
              <div className="mt-1 flex gap-4 text-sm">
                <button
                  type="button"
                  className="text-accent min-h-11 cursor-pointer"
                  onClick={() => setOpen(expense)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="text-danger min-h-11 cursor-pointer"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm("Delete this expense? Its receipts stay on the trip.")) {
                      return;
                    }
                    run(async () => api.deleteExpense(trip.id, expense.id).then(reload));
                  }}
                >
                  Delete
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

function ReceiptList({ trip, receipts, reload }: SectionProps & { receipts: Receipt[] }) {
  const { busy, error, run } = useAction();
  if (receipts.length === 0) return null;
  return (
    <>
      <ul className="mt-2 space-y-1">
        {receipts.map((receipt) => (
          <li
            key={receipt.id}
            className="bg-tint flex items-center justify-between gap-2 rounded-md pl-3 text-sm"
          >
            <a
              href={api.receiptUrl(trip.id, receipt.id)}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-11 min-w-0 items-center"
            >
              <span className="truncate">{receipt.filename}</span>
            </a>
            <button
              type="button"
              className="size-11 shrink-0 cursor-pointer"
              aria-label={`Delete ${receipt.filename}`}
              disabled={busy}
              onClick={() => {
                if (!window.confirm(`Delete ${receipt.filename}?`)) return;
                run(async () => api.deleteReceipt(trip.id, receipt.id).then(reload));
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <ErrorText>{error}</ErrorText>
    </>
  );
}

function LooseReceipts({ trip, reload }: SectionProps) {
  const { busy, error, run } = useAction();
  const loose = trip.receipts.filter((receipt) => receipt.expenseId === null);
  return (
    <section>
      <h2 className="text-lg font-semibold">Other receipts and tickets</h2>
      <p className="text-muted text-sm">For files that do not belong to one expense.</p>
      <ReceiptList trip={trip} receipts={loose} reload={reload} />
      <label className="button has-focus-visible:outline-accent mt-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
        {busy ? "Uploading…" : "Add files"}
        <input
          type="file"
          multiple
          className="sr-only"
          accept="image/*,application/pdf"
          disabled={busy}
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            run(async () => {
              const failures = await uploadAll(trip.id, files, null);
              await reload();
              if (failures.length > 0) {
                throw new Error(`These files were not added. ${failures.join(". ")}`);
              }
            });
          }}
        />
      </label>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}

function Actions({ trip }: { trip: TripDetail }) {
  const { busy, error, run } = useAction();
  return (
    <section className="border-line border-t pt-6">
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => run(async () => exportTrip(trip))}
        >
          Export with receipts
        </button>
        <a className="button" href={api.calendarUrl(trip.id)}>
          Add to calendar
        </a>
        <button
          type="button"
          className="button button-danger sm:ml-auto"
          disabled={busy}
          onClick={() => {
            if (!window.confirm("Delete this trip with all its expenses and receipts?")) return;
            run(async () => api.deleteTrip(trip.id).then(() => navigate("/")));
          }}
        >
          Delete trip
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
