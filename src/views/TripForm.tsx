import { useId, useState, type SubmitEvent } from "react";
import { FIRST_DATE, LAST_DATE, type TripInput } from "../../shared/model.ts";
import { ErrorText, InputField, SelectField } from "../components.tsx";
import { Button } from "../components/ui/button.tsx";
import { Checkbox } from "../components/ui/checkbox.tsx";
import { Field, FieldGroup, FieldLabel } from "../components/ui/field.tsx";
import { Textarea } from "../components/ui/textarea.tsx";
import { useAction } from "../hooks.ts";
import { today } from "../labels.ts";

const TIME_ZONES = Object.fromEntries(
  [...new Set([localTimeZone(), "UTC", ...Intl.supportedValuesOf("timeZone")])].map((zone) => [
    zone,
    zone.replaceAll("_", " "),
  ]),
);

function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function emptyTrip(): TripInput {
  return {
    title: "",
    purpose: "",
    destination: "",
    lodging: "",
    notes: "",
    startDate: today(),
    endDate: today(),
    startTime: null,
    endTime: null,
    timeZone: localTimeZone(),
  };
}

export function TripForm({
  initial,
  onSave,
  onCancel,
}: {
  initial: TripInput;
  onSave: (trip: TripInput) => Promise<unknown>;
  onCancel: () => void;
}) {
  const id = useId();
  const [trip, setTrip] = useState(initial);
  const { busy, error, run } = useAction();
  const set = (change: Partial<TripInput>) => setTrip((current) => ({ ...current, ...change }));
  const allDay = trip.startTime === null;
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    run(async () => onSave(trip));
  };
  return (
    <form onSubmit={submit}>
      <FieldGroup>
        <InputField
          label="Title"
          required
          maxLength={120}
          value={trip.title}
          onChange={(event) => set({ title: event.target.value })}
        />
        <InputField
          label="Destination"
          maxLength={200}
          value={trip.destination}
          onChange={(event) => set({ destination: event.target.value })}
        />
        <div className="grid grid-cols-2 gap-4">
          <InputField
            label="From"
            type="date"
            required
            min={FIRST_DATE}
            max={LAST_DATE}
            value={trip.startDate}
            onChange={(event) => {
              const startDate = event.target.value;
              set({
                startDate,
                endDate: trip.endDate < startDate ? startDate : trip.endDate,
              });
            }}
          />
          <InputField
            label="To"
            type="date"
            required
            min={trip.startDate}
            max={LAST_DATE}
            value={trip.endDate}
            onChange={(event) => set({ endDate: event.target.value })}
          />
        </div>
        <Field orientation="horizontal">
          <Checkbox
            id={`${id}-all-day`}
            checked={allDay}
            onCheckedChange={(checked) =>
              set(
                checked === true
                  ? { startTime: null, endTime: null }
                  : { startTime: "08:00", endTime: "17:00" },
              )
            }
          />
          <FieldLabel htmlFor={`${id}-all-day`}>All day</FieldLabel>
        </Field>
        {!allDay && (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <InputField
              label="Departure"
              type="time"
              required
              value={trip.startTime ?? ""}
              onChange={(event) => set({ startTime: event.target.value })}
            />
            <InputField
              label="Return"
              type="time"
              required
              value={trip.endTime ?? ""}
              onChange={(event) => set({ endTime: event.target.value })}
            />
            <div className="col-span-2 sm:col-span-1">
              <SelectField
                label="Time zone"
                value={trip.timeZone}
                options={{ [trip.timeZone]: trip.timeZone, ...TIME_ZONES }}
                onChange={(timeZone) => set({ timeZone })}
              />
            </div>
          </div>
        )}
        <InputField
          label="Purpose"
          maxLength={500}
          value={trip.purpose}
          onChange={(event) => set({ purpose: event.target.value })}
        />
        <InputField
          label="Lodging"
          maxLength={300}
          value={trip.lodging}
          onChange={(event) => set({ lodging: event.target.value })}
        />
        <Field>
          <FieldLabel htmlFor={`${id}-notes`}>Notes</FieldLabel>
          <Textarea
            id={`${id}-notes`}
            className="min-h-24"
            maxLength={5000}
            value={trip.notes}
            onChange={(event) => set({ notes: event.target.value })}
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-3">
          <Button type="submit" size="lg" disabled={busy} focusableWhenDisabled>
            Save trip
          </Button>
          <Button variant="outline" size="lg" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
