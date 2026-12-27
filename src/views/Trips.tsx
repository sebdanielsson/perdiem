import type { TripSummary } from "../../shared/model.ts";
import { api } from "../api.ts";
import { DeadlineText, ErrorText, Link, StatusBadge } from "../components.tsx";
import { useLoad, useTitle } from "../hooks.ts";
import { formatDates, sumByCurrency } from "../labels.ts";
import { useReloadAfterUpload } from "../uploads.ts";

export function Trips() {
  useTitle("Trips");
  const { data: trips, error, reload } = useLoad(api.trips);
  useReloadAfterUpload(reload);
  const owed = (trips ?? [])
    .filter((trip) => trip.status !== "paid_out")
    .flatMap((trip) => trip.totals.filter((total) => total.paidBy === "me"));
  return (
    <>
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Trips</h1>
          {owed.length > 0 && (
            <p className="text-muted mt-1 text-sm">
              You are owed <strong className="text-ink">{sumByCurrency(owed)}</strong>
            </p>
          )}
        </div>
        <Link href="/new" className="button button-primary shrink-0">
          New trip
        </Link>
      </div>
      <ErrorText>{error?.message}</ErrorText>
      {trips?.length === 0 && (
        <p className="border-line text-muted rounded-lg border border-dashed p-8 text-center">
          No trips yet. Add the next one, and its receipts as you go.
        </p>
      )}
      <ul className="space-y-3">
        {trips?.map((trip) => (
          <li key={trip.id}>
            <TripCard trip={trip} />
          </li>
        ))}
      </ul>
    </>
  );
}

function TripCard({ trip }: { trip: TripSummary }) {
  const receipts = `${trip.receiptCount} ${trip.receiptCount === 1 ? "receipt" : "receipts"}`;
  return (
    <Link
      href={`/trips/${trip.id}`}
      className="border-line bg-card hover:border-accent block rounded-lg border p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 font-medium break-words">{trip.title}</h2>
        <StatusBadge trip={trip} />
      </div>
      <p className="text-muted mt-1 text-sm">
        {[formatDates(trip), trip.destination].filter(Boolean).join(" · ")}
      </p>
      <DeadlineText trip={trip} />
      <p className="border-line mt-3 flex justify-between gap-3 border-t border-dashed pt-3 text-sm tabular-nums">
        <span>{sumByCurrency(trip.totals) || "No expenses"}</span>
        <span className="text-muted">{receipts}</span>
      </p>
    </Link>
  );
}
