import type { TripSummary } from "../../shared/model.ts";
import { api } from "../api.ts";
import { DeadlineText, ErrorText, Link, ReceiptText, StatusBadge } from "../components.tsx";
import { Button } from "../components/ui/button.tsx";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "../components/ui/card.tsx";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../components/ui/empty.tsx";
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
            <p className="text-muted-foreground mt-1 text-sm">
              You are owed <strong className="text-foreground">{sumByCurrency(owed)}</strong>
            </p>
          )}
        </div>
        <Button size="lg" render={<Link href="/new" />}>
          New trip
        </Button>
      </div>
      <ErrorText>{error?.message}</ErrorText>
      {trips?.length === 0 && (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No trips yet</EmptyTitle>
            <EmptyDescription>Add the next one, and its receipts as you go.</EmptyDescription>
          </EmptyHeader>
        </Empty>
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
    <Link href={`/trips/${trip.id}`} className="group block rounded-lg">
      <Card size="sm" className="group-hover:ring-primary">
        <CardHeader>
          <CardTitle>
            <h2 className="wrap-anywhere">{trip.title}</h2>
          </CardTitle>
          <CardDescription>
            {[formatDates(trip), trip.destination].filter(Boolean).join(" · ")}
          </CardDescription>
          <CardAction>
            <StatusBadge trip={trip} />
          </CardAction>
        </CardHeader>
        <CardContent className="empty:hidden">
          <DeadlineText trip={trip} />
          <ReceiptText trip={trip} hasReceipts={trip.receiptCount > 0} />
        </CardContent>
        <CardFooter className="justify-between gap-3 border-t tabular-nums">
          <span>{sumByCurrency(trip.totals) || "No expenses"}</span>
          <span className="text-muted-foreground">{receipts}</span>
        </CardFooter>
      </Card>
    </Link>
  );
}
