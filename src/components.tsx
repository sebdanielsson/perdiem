import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { STATUS_LABELS, type Trip } from "../shared/model.ts";
import { navigate } from "./hooks.ts";
import { reportDeadline, today } from "./labels.ts";
import { useProfile } from "./profile.ts";

export function Link({ href, ...props }: ComponentProps<"a"> & { href: string }) {
  const follow = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(href);
  };
  return <a href={href} onClick={follow} {...props} />;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}

export function Select<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Record<T, string>;
  onChange: (value: T) => void;
}) {
  return (
    <select className="field" value={value} onChange={(event) => onChange(event.target.value as T)}>
      {(Object.entries(options) as [T, string][]).map(([key, label]) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </select>
  );
}

export function ErrorText({ children }: { children: string | null | undefined }) {
  return children ? (
    <p role="alert" className="text-danger text-sm">
      {children}
    </p>
  ) : null;
}

const BADGE_STYLES = {
  upcoming: "border-line text-muted",
  not_reported: "border-accent text-accent",
  reported: "border-transparent bg-tint text-accent",
  paid_out: "border-transparent bg-accent text-on-accent",
};

export function StatusBadge({ trip }: { trip: Pick<Trip, "status" | "startDate"> }) {
  const upcoming = trip.status === "not_reported" && trip.startDate > today();
  return (
    <span
      className={`inline-block shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${BADGE_STYLES[upcoming ? "upcoming" : trip.status]}`}
    >
      {upcoming ? "Upcoming" : STATUS_LABELS[trip.status]}
    </span>
  );
}

export function DeadlineText({ trip }: { trip: Trip }) {
  const deadline = reportDeadline(trip, useProfile().profile);
  return deadline ? (
    <p className={`mt-1 text-sm ${deadline.urgent ? "text-danger font-medium" : "text-muted"}`}>
      {deadline.text}
    </p>
  ) : null;
}
