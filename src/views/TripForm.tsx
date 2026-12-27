import { useState, type SubmitEvent } from "react";
import { FIRST_DATE, LAST_DATE, type TripInput } from "../../shared/model.ts";
import { ErrorText, Field, Select } from "../components.tsx";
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
  const [trip, setTrip] = useState(initial);
  const { busy, error, run } = useAction();
  const set = (change: Partial<TripInput>) => setTrip((current) => ({ ...current, ...change }));
  const allDay = trip.startTime === null;
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    run(async () => onSave(trip));
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Title">
        <input
          className="field"
          required
          maxLength={120}
          value={trip.title}
          onChange={(event) => set({ title: event.target.value })}
        />
      </Field>
      <Field label="Destination">
        <input
          className="field"
          maxLength={200}
          value={trip.destination}
          onChange={(event) => set({ destination: event.target.value })}
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="From">
          <input
            className="field"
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
        </Field>
        <Field label="To">
          <input
            className="field"
            type="date"
            required
            min={trip.startDate}
            max={LAST_DATE}
            value={trip.endDate}
            onChange={(event) => set({ endDate: event.target.value })}
          />
        </Field>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          className="accent-accent size-5"
          checked={allDay}
          onChange={(event) =>
            set(
              event.target.checked
                ? { startTime: null, endTime: null }
                : { startTime: "08:00", endTime: "17:00" },
            )
          }
        />
        All day
      </label>
      {!allDay && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Field label="Departure">
            <input
              className="field"
              type="time"
              required
              value={trip.startTime ?? ""}
              onChange={(event) => set({ startTime: event.target.value })}
            />
          </Field>
          <Field label="Return">
            <input
              className="field"
              type="time"
              required
              value={trip.endTime ?? ""}
              onChange={(event) => set({ endTime: event.target.value })}
            />
          </Field>
          <div className="col-span-2 sm:col-span-1">
            <Field label="Time zone">
              <Select
                value={trip.timeZone}
                options={{ [trip.timeZone]: trip.timeZone, ...TIME_ZONES }}
                onChange={(timeZone) => set({ timeZone })}
              />
            </Field>
          </div>
        </div>
      )}
      <Field label="Purpose">
        <input
          className="field"
          maxLength={500}
          value={trip.purpose}
          onChange={(event) => set({ purpose: event.target.value })}
        />
      </Field>
      <Field label="Lodging">
        <input
          className="field"
          maxLength={300}
          value={trip.lodging}
          onChange={(event) => set({ lodging: event.target.value })}
        />
      </Field>
      <Field label="Notes">
        <textarea
          className="field"
          rows={4}
          maxLength={5000}
          value={trip.notes}
          onChange={(event) => set({ notes: event.target.value })}
        />
      </Field>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-3">
        <button type="submit" className="button button-primary" aria-disabled={busy}>
          Save trip
        </button>
        <button type="button" className="button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
