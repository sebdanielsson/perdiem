import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { CURRENCY_CODES } from "../../shared/currencies.ts";
import {
  decimalAmount,
  FIRST_DATE,
  LAST_DATE,
  parseAmount,
  type Category,
  type Expense,
  type ExpenseInput,
  type Payer,
} from "../../shared/model.ts";
import { ErrorText, Field, Select } from "../components.tsx";
import { useAction } from "../hooks.ts";
import { CATEGORY_LABELS, PAYER_LABELS } from "../labels.ts";

const CURRENCIES = Object.fromEntries(
  [...new Set(["SEK", "EUR", "NOK", "DKK", "USD", "GBP", ...CURRENCY_CODES])].map((code) => [
    code,
    code,
  ]),
);

export function ExpenseForm({
  initial,
  defaults,
  onSave,
  onCancel,
}: {
  initial: Expense | null;
  defaults: { date: string; currency: string };
  /** `files` are new receipts for the expense. */
  onSave: (expense: ExpenseInput, files: File[]) => Promise<unknown>;
  onCancel: () => void;
}) {
  const [date, setDate] = useState(initial?.date ?? defaults.date);
  const [category, setCategory] = useState<Category>(initial?.category ?? "transport");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [currency, setCurrency] = useState(initial?.currency ?? defaults.currency);
  const [amount, setAmount] = useState(
    initial ? decimalAmount(initial.amount, initial.currency) : "",
  );
  const [vat, setVat] = useState(
    initial && initial.vat !== null ? decimalAmount(initial.vat, initial.currency) : "",
  );
  const [paidBy, setPaidBy] = useState<Payer>(initial?.paidBy ?? "me");
  const [files, setFiles] = useState<File[]>([]);
  const { busy, error, run } = useAction();

  const form = useRef<HTMLFormElement>(null);
  // The button that opened the form is gone.
  useEffect(() => form.current?.focus({ preventScroll: true }), []);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    run(async () => {
      const parsedAmount = parseAmount(amount, currency);
      const parsedVat = vat.trim() ? parseAmount(vat, currency) : null;
      const example = decimalAmount(123_450, currency);
      if (parsedAmount === null) throw new Error(`Write the amount like ${example}`);
      if (vat.trim() && parsedVat === null) throw new Error(`Write the VAT like ${example}`);
      await onSave(
        { date, category, description, currency, amount: parsedAmount, vat: parsedVat, paidBy },
        files,
      );
    });
  };

  return (
    <form
      ref={form}
      tabIndex={-1}
      aria-label={initial ? "Edit expense" : "New expense"}
      onSubmit={submit}
      className="border-line bg-card space-y-4 rounded-lg border p-4 outline-none"
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Amount">
          <input
            className="field tabular-nums"
            required
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Field>
        <Field label="Currency">
          <Select value={currency} options={CURRENCIES} onChange={setCurrency} />
        </Field>
        <Field label="VAT (optional)">
          <input
            className="field tabular-nums"
            inputMode="decimal"
            autoComplete="off"
            value={vat}
            onChange={(event) => setVat(event.target.value)}
          />
        </Field>
        <Field label="Date">
          <input
            className="field"
            type="date"
            required
            min={FIRST_DATE}
            max={LAST_DATE}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
        <Field label="Category">
          <Select value={category} options={CATEGORY_LABELS} onChange={setCategory} />
        </Field>
        <Field label="Payment">
          <Select value={paidBy} options={PAYER_LABELS} onChange={setPaidBy} />
        </Field>
      </div>
      <Field label="Description">
        <input
          className="field"
          maxLength={300}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>
      <Field label="Add receipts">
        <input
          className="field"
          type="file"
          multiple
          accept="image/*,application/pdf"
          onChange={(event) => setFiles([...(event.target.files ?? [])])}
        />
      </Field>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-3">
        <button type="submit" className="button button-primary" aria-disabled={busy}>
          {busy ? "Saving…" : "Save expense"}
        </button>
        <button type="button" className="button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
