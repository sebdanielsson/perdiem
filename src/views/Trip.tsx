import { ArrowLeftIcon, Trash2Icon } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import {
  formatAmount,
  STATUSES,
  STATUS_LABELS,
  type Expense,
  type ExpenseInput,
  type Receipt,
  type Status,
  type TripDetail,
} from "../../shared/model.ts";
import { api } from "../api.ts";
import { ConfirmButton, DeadlineText, ErrorText, Link, ReceiptText } from "../components.tsx";
import { Button } from "../components/ui/button.tsx";
import { FieldLegend, FieldSet } from "../components/ui/field.tsx";
import { Item, ItemActions, ItemContent, ItemTitle } from "../components/ui/item.tsx";
import { Separator } from "../components/ui/separator.tsx";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group.tsx";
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
      <Link href="/" className="text-muted-foreground inline-flex items-center gap-1 text-sm">
        <ArrowLeftIcon className="size-4" />
        All trips
      </Link>
      <div className="mt-3 flex items-start justify-between gap-3">
        <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">{trip.title}</h1>
        <Button variant="outline" size="lg" onClick={onEdit}>
          Edit
        </Button>
      </div>
      <p className="text-muted-foreground mt-1">
        {[formatDates(trip), trip.destination].filter(Boolean).join(" · ")}
      </p>
      {times && <p className="text-muted-foreground text-sm">{times}</p>}
      {facts.length > 0 && (
        <dl className="mt-4 space-y-3">
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt className="text-muted-foreground text-sm">{name}</dt>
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
    <FieldSet aria-busy={busy}>
      <FieldLegend>
        <h2>Expense report</h2>
      </FieldLegend>
      {/* Not disabled while saving: that would drop keyboard focus. `run` ignores changes then. */}
      <ToggleGroup
        aria-label="Expense report"
        variant="outline"
        size="lg"
        spacing={0}
        className="w-full"
        deselectable={false}
        value={[trip.status]}
        onValueChange={([status]) => {
          if (status) run(async () => api.setStatus(trip.id, status as Status).then(reload));
        }}
      >
        {STATUSES.map((status) => (
          <ToggleGroupItem
            key={status}
            value={status}
            className="aria-pressed:bg-primary aria-pressed:text-primary-foreground flex-1"
          >
            {STATUS_LABELS[status]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <DeadlineText trip={trip} />
      <ReceiptText trip={trip} hasReceipts={trip.receipts.length > 0} />
      <ErrorText>{error}</ErrorText>
    </FieldSet>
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
          <h2 className="font-medium">Expenses</h2>
          <p className="text-muted-foreground text-sm tabular-nums">
            {sumByCurrency(trip.expenses) || "Nothing yet"}
          </p>
        </div>
        {open !== "new" && (
          <Button size="lg" disabled={open !== null} onClick={() => setOpen("new")}>
            Add expense
          </Button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      {open === "new" && form(null)}
      <ul className="divide-y">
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
              <p className="text-muted-foreground text-sm">
                {expense.date} · {CATEGORY_LABELS[expense.category]} ·{" "}
                {PAYER_LABELS[expense.paidBy]}
              </p>
              <ReceiptList
                trip={trip}
                receipts={trip.receipts.filter((receipt) => receipt.expenseId === expense.id)}
                reload={reload}
                onDeleted={focusSection}
              />
              <div className="mt-2 flex gap-2">
                <Button
                  variant="outline"
                  aria-label={`Edit ${nameOf(expense)}`}
                  disabled={open !== null}
                  onClick={() => setOpen(expense)}
                >
                  Edit
                </Button>
                <ConfirmButton
                  variant="destructive"
                  aria-label={`Delete ${nameOf(expense)}`}
                  disabled={busy}
                  focusableWhenDisabled
                  title="Delete this expense?"
                  description="Its receipts stay on the trip."
                  action="Delete expense"
                  onConfirm={() =>
                    run(async () => {
                      await api.deleteExpense(trip.id, expense.id);
                      await reload();
                      focusSection();
                    })
                  }
                >
                  Delete
                </ConfirmButton>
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
          <li key={receipt.id}>
            <Item variant="muted" size="xs">
              <ItemContent className="min-w-0">
                <ItemTitle>
                  <a
                    href={api.receiptUrl(trip.id, receipt.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="wrap-anywhere hover:underline"
                  >
                    {receipt.filename}
                  </a>
                </ItemTitle>
              </ItemContent>
              <ItemActions>
                <ConfirmButton
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${receipt.filename}`}
                  disabled={busy}
                  focusableWhenDisabled
                  title="Delete this receipt?"
                  description={receipt.filename}
                  action="Delete receipt"
                  onConfirm={() =>
                    run(async () => {
                      await api.deleteReceipt(trip.id, receipt.id);
                      await reload();
                      onDeleted();
                    })
                  }
                >
                  <Trash2Icon />
                </ConfirmButton>
              </ItemActions>
            </Item>
          </li>
        ))}
      </ul>
      <ErrorText>{error}</ErrorText>
    </>
  );
}

function LooseReceipts({ trip, reload }: SectionProps) {
  const section = useRef<HTMLElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const loose = trip.receipts.filter((receipt) => receipt.expenseId === null);
  return (
    <section ref={section} tabIndex={-1} className="outline-none">
      <h2 className="font-medium">Other receipts and tickets</h2>
      <p className="text-muted-foreground text-sm">For files that do not belong to one expense.</p>
      <ReceiptList
        trip={trip}
        receipts={loose}
        reload={reload}
        onDeleted={() => section.current?.focus({ preventScroll: true })}
      />
      <Button variant="outline" size="lg" className="mt-3" onClick={() => picker.current?.click()}>
        Add files
      </Button>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        accept="image/*,application/pdf"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          void uploadReceipts(trip.id, files, null);
        }}
      />
    </section>
  );
}

function Actions({ trip }: { trip: TripDetail }) {
  const uploading = useUploads().active > 0;
  const { busy, error, run } = useAction();
  return (
    <section className="space-y-4">
      <Separator />
      <div className="flex flex-wrap gap-3">
        <Button
          variant="outline"
          size="lg"
          // The zip would lack the files that are still on their way.
          disabled={busy || uploading}
          focusableWhenDisabled
          // What is on screen can be older than the last upload.
          onClick={() => run(async () => exportTrip(await api.trip(trip.id)))}
        >
          Export with receipts
        </Button>
        <Button
          variant="outline"
          size="lg"
          // The browser would ask whether to leave the page and stop the uploads.
          disabled={busy || uploading}
          focusableWhenDisabled
          onClick={() =>
            run(async () => {
              // An error at the address below would replace the app, so it has to come up here.
              await api.trip(trip.id);
              // Not fetched like the export: phones offer to add the event when they open it.
              window.location.assign(api.calendarUrl(trip.id));
            })
          }
        >
          Add to calendar
        </Button>
        <ConfirmButton
          variant="destructive"
          size="lg"
          className="sm:ml-auto"
          disabled={busy}
          focusableWhenDisabled
          title="Delete this trip?"
          description="All its expenses and receipts are deleted too."
          action="Delete all"
          onConfirm={() => run(async () => api.deleteTrip(trip.id).then(() => navigate("/")))}
        >
          Delete trip
        </ConfirmButton>
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
