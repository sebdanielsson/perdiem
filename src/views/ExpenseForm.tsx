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
import { ErrorText, InputField, SelectField } from "../components.tsx";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent } from "../components/ui/card.tsx";
import { FieldGroup } from "../components/ui/field.tsx";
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
      className="outline-none"
    >
      <Card>
        <CardContent>
          <FieldGroup>
            <div className="grid grid-cols-2 gap-4">
              <InputField
                label="Amount"
                className="tabular-nums"
                required
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
              <SelectField
                label="Currency"
                value={currency}
                options={CURRENCIES}
                onChange={setCurrency}
              />
              <InputField
                label="VAT (optional)"
                className="tabular-nums"
                inputMode="decimal"
                autoComplete="off"
                value={vat}
                onChange={(event) => setVat(event.target.value)}
              />
              <InputField
                label="Date"
                type="date"
                required
                min={FIRST_DATE}
                max={LAST_DATE}
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
              <SelectField
                label="Category"
                value={category}
                options={CATEGORY_LABELS}
                onChange={setCategory}
              />
              <SelectField
                label="Payment"
                value={paidBy}
                options={PAYER_LABELS}
                onChange={setPaidBy}
              />
            </div>
            <InputField
              label="Description"
              maxLength={300}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
            <InputField
              label="Add receipts"
              type="file"
              multiple
              accept="image/*,application/pdf"
              onChange={(event) => setFiles([...(event.target.files ?? [])])}
            />
            <ErrorText>{error}</ErrorText>
            <div className="flex gap-3">
              <Button type="submit" size="lg" disabled={busy} focusableWhenDisabled>
                {busy ? "Saving…" : "Save expense"}
              </Button>
              <Button variant="outline" size="lg" disabled={busy} onClick={onCancel}>
                Cancel
              </Button>
            </div>
          </FieldGroup>
        </CardContent>
      </Card>
    </form>
  );
}
