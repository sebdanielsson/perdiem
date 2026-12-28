import { useId, useState, type ComponentProps, type MouseEvent } from "react";
import { STATUS_LABELS, type Trip } from "../shared/model.ts";
import { Alert, AlertDescription } from "./components/ui/alert.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./components/ui/alert-dialog.tsx";
import { Badge } from "./components/ui/badge.tsx";
import { Button } from "./components/ui/button.tsx";
import { Field, FieldLabel } from "./components/ui/field.tsx";
import { Input } from "./components/ui/input.tsx";
import { NativeSelect, NativeSelectOption } from "./components/ui/native-select.tsx";
import { navigate } from "./hooks.ts";
import { receiptNotice, reportDeadline, today, type Deadline } from "./labels.ts";
import { useProfile } from "./profile.ts";

export function Link({ href, onClick, ...props }: ComponentProps<"a"> & { href: string }) {
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(href);
  };
  return <a href={href} onClick={follow} {...props} />;
}

export function InputField({ label, ...props }: ComponentProps<typeof Input> & { label: string }) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} {...props} />
    </Field>
  );
}

/** The browser's own list: the time zones and currencies are long, and phones show it best. */
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Record<T, string>;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {(Object.entries(options) as [T, string][]).map(([key, text]) => (
          <NativeSelectOption key={key} value={key}>
            {text}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
}

export function ErrorText({ children }: { children: string | null | undefined }) {
  return children ? (
    <Alert variant="destructive">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  ) : null;
}

/** A button that asks before it does something that cannot be undone. */
export function ConfirmButton({
  title,
  description,
  action,
  onConfirm,
  ...button
}: Omit<ComponentProps<typeof Button>, "onClick" | "title"> & {
  title: string;
  description: string;
  /** What the button that agrees says. */
  action: string;
  onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button {...button} />} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel size="lg">Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            size="lg"
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const BADGE_VARIANTS = {
  upcoming: "ghost",
  not_reported: "outline",
  reported: "secondary",
  paid_out: "default",
} as const;

export function StatusBadge({ trip }: { trip: Pick<Trip, "status" | "startDate"> }) {
  const upcoming = trip.status === "not_reported" && trip.startDate > today();
  return (
    <Badge variant={BADGE_VARIANTS[upcoming ? "upcoming" : trip.status]}>
      {upcoming ? "Upcoming" : STATUS_LABELS[trip.status]}
    </Badge>
  );
}

export function DeadlineText({ trip }: { trip: Trip }) {
  return <Notice notice={reportDeadline(trip, useProfile().profile)} />;
}

export function ReceiptText({ trip, hasReceipts }: { trip: Trip; hasReceipts: boolean }) {
  return <Notice notice={receiptNotice(trip, hasReceipts, useProfile().profile)} />;
}

function Notice({ notice }: { notice: Deadline | null }) {
  return notice ? (
    <p className={notice.urgent ? "text-destructive font-medium" : "text-muted-foreground"}>
      {notice.text}
    </p>
  ) : null;
}
