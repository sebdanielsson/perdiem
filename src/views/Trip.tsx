import { useCallback, useRef, useState } from "react";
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
import { navigate, useAction, useFocusOnChange, useLoad, useTitle } from "../hooks.ts";
import {
  CATEGORY_LABELS,
  formatDates,
  formatTimes,
  PAYER_LABELS,
  sumByCurrency,
  today,
} from "../labels.ts";
import { uploadReceipts, useReloadAfterUpload, useUploads } from "../uploads.ts";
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
  const view = useFocusOnChange<HTMLDivElement>(editing);
  useReloadAfterUpload(reload);
  if (!trip) return <ErrorText>{error?.message}</ErrorText>;
  if (editing) {
    return (
      <div ref={view} tabIndex={-1} className="outline-none">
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
      </div>
    );
  }
  return (
    <div ref={view} tabIndex={-1} className="space-y-8 outline-none">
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
  const times = formatTimes(trip);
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
            className="has-checked:bg-accent has-checked:text-on-accent flex min-h-11 cursor-pointer items-center justify-center text-sm font-medium has-focus-visible:outline-2 has-focus-visible:-outline-offset-4 has-focus-visible:outline-current"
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

const nameOf = (expense: Expense) => expense.description || CATEGORY_LABELS[expense.category];

function Expenses({ trip, reload }: SectionProps) {
  const [selected, setOpen] = useState<"new" | Expense | null>(null);
  // An expense can be deleted while its form is open, here or in another tab.
  const open =
    selected === "new" || trip.expenses.some(({ id }) => id === selected?.id) ? selected : null;
  const section = useRef<HTMLElement>(null);
  const { busy, error, run } = useAction();
  const lastCurrency = trip.expenses.at(-1)?.currency ?? "SEK";
  const now = today();
  const duringTrip = now >= trip.startDate && now <= trip.endDate;

  // For when the control that had focus is gone.
  const focusSection = () => section.current?.focus({ preventScroll: true });
  const close = () => {
    setOpen(null);
    focusSection();
  };

  const save = async (id: string | null, input: ExpenseInput, files: File[]) => {
    let expenseId = id;
    if (expenseId) await api.updateExpense(trip.id, expenseId, input);
    else expenseId = (await api.createExpense(trip.id, input)).id;
    // The expense is saved by now. Uploads take longer and can fail, so they go on by themselves:
    // saving again would add the expense twice.
    close();
    void uploadReceipts(trip.id, files, expenseId);
    await reload();
  };

  const form = (expense: Expense | null) => (
    <ExpenseForm
      initial={expense}
      defaults={{ date: duringTrip ? now : trip.startDate, currency: lastCurrency }}
      onSave={async (input, files) => save(expense?.id ?? null, input, files)}
      onCancel={close}
    />
  );

  return (
    <section ref={section} tabIndex={-1} className="outline-none">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Expenses</h2>
          <p className="text-muted text-sm tabular-nums">
            {sumByCurrency(trip.expenses) || "Nothing yet"}
          </p>
        </div>
        {open !== "new" && (
          <button
            type="button"
            className="button button-primary"
            disabled={open !== null}
            onClick={() => setOpen("new")}
          >
            Add expense
          </button>
        )}
      </div>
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
                <p className="min-w-0 font-medium break-words">{nameOf(expense)}</p>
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
                onDeleted={focusSection}
              />
              <div className="mt-1 flex gap-4 text-sm">
                <button
                  type="button"
                  className="text-accent min-h-11 cursor-pointer disabled:cursor-default disabled:opacity-60"
                  aria-label={`Edit ${nameOf(expense)}`}
                  disabled={open !== null}
                  onClick={() => setOpen(expense)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="text-danger min-h-11 cursor-pointer aria-disabled:cursor-default aria-disabled:opacity-60"
                  aria-label={`Delete ${nameOf(expense)}`}
                  aria-disabled={busy}
                  onClick={() => {
                    if (
                      busy ||
                      !window.confirm("Delete this expense? Its receipts stay on the trip.")
                    ) {
                      return;
                    }
                    run(async () => {
                      await api.deleteExpense(trip.id, expense.id);
                      await reload();
                      focusSection();
                    });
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

function ReceiptList({
  trip,
  receipts,
  reload,
  onDeleted,
}: SectionProps & { receipts: Receipt[]; onDeleted: () => void }) {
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
              className="size-11 shrink-0 cursor-pointer aria-disabled:cursor-default aria-disabled:opacity-60"
              aria-label={`Delete ${receipt.filename}`}
              aria-disabled={busy}
              onClick={() => {
                if (busy || !window.confirm(`Delete ${receipt.filename}?`)) return;
                run(async () => {
                  await api.deleteReceipt(trip.id, receipt.id);
                  await reload();
                  onDeleted();
                });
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
  const section = useRef<HTMLElement>(null);
  const loose = trip.receipts.filter((receipt) => receipt.expenseId === null);
  return (
    <section ref={section} tabIndex={-1} className="outline-none">
      <h2 className="text-lg font-semibold">Other receipts and tickets</h2>
      <p className="text-muted text-sm">For files that do not belong to one expense.</p>
      <ReceiptList
        trip={trip}
        receipts={loose}
        reload={reload}
        onDeleted={() => section.current?.focus({ preventScroll: true })}
      />
      <label className="button has-focus-visible:outline-accent mt-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
        Add files
        <input
          type="file"
          multiple
          className="sr-only"
          accept="image/*,application/pdf"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            void uploadReceipts(trip.id, files, null);
          }}
        />
      </label>
    </section>
  );
}

function Actions({ trip }: { trip: TripDetail }) {
  const uploading = useUploads().active > 0;
  const { busy, error, run } = useAction();
  return (
    <section className="border-line border-t pt-6">
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="button"
          // The zip would lack the files that are still on their way.
          aria-disabled={busy || uploading}
          onClick={() => {
            // What is on screen can be older than the last upload.
            if (!uploading) run(async () => exportTrip(await api.trip(trip.id)));
          }}
        >
          Export with receipts
        </button>
        <button
          type="button"
          className="button"
          // The browser would ask whether to leave the page and stop the uploads.
          aria-disabled={busy || uploading}
          onClick={() => {
            if (uploading) return;
            run(async () => {
              // An error at the address below would replace the app, so it has to come up here.
              await api.trip(trip.id);
              // Not fetched like the export: phones offer to add the event when they open it.
              window.location.assign(api.calendarUrl(trip.id));
            });
          }}
        >
          Add to calendar
        </button>
        <button
          type="button"
          className="button button-danger sm:ml-auto"
          aria-disabled={busy}
          onClick={() => {
            if (busy || !window.confirm("Delete this trip with all its expenses and receipts?"))
              return;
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
