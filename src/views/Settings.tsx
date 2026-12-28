import { useState, type SubmitEvent } from "react";
import {
  MAX_DAYS,
  RECEIPT_WARNING_DAYS,
  type FeedMode,
  type FeedStatus,
} from "../../shared/model.ts";
import { api } from "../api.ts";
import { ConfirmButton, ErrorText, InputField, SelectField } from "../components.tsx";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert.tsx";
import { Button } from "../components/ui/button.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "../components/ui/card.tsx";
import { FieldGroup } from "../components/ui/field.tsx";
import { useAction, useFocusOnChange, useLoad, useTitle } from "../hooks.ts";
import { formatBytes, REPORT_FROM_LABELS } from "../labels.ts";
import { useProfile } from "../profile.ts";

const MODES: Record<FeedMode, string> = {
  full: "All but expenses and receipts",
  away: "Only “Away” with dates and times",
};

export function Settings() {
  useTitle("Settings");
  const { data: feed, error, reload, replace } = useLoad(api.feed);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <ReportLimit />
      <ReceiptLimit />
      <ErrorText>{error?.message}</ErrorText>
      {feed && <CalendarFeed feed={feed} reload={reload} replace={replace} />}
    </div>
  );
}

function ReportLimit() {
  const { profile, reload } = useProfile();
  const [days, setDays] = useState(String(profile.reportDays ?? ""));
  const [from, setFrom] = useState(profile.reportFrom);
  const { busy, error, run } = useAction();
  const reportDays = days ? Number(days) : null;
  const saved = reportDays === profile.reportDays && from === profile.reportFrom;
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    // Not disabled: that would drop keyboard focus when saving.
    if (saved) return;
    run(async () => api.updateSettings({ reportDays, reportFrom: from }).then(reload));
  };
  return (
    <form onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Reporting deadline</h2>
          </CardTitle>
          <CardDescription>
            Your employer decides how soon you must report a trip’s expenses. Leave the days empty
            for no deadline.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <InputField
              label="Days"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_DAYS}
              value={days}
              onChange={(event) => setDays(event.target.value)}
            />
            <SelectField
              label="Counted from"
              value={from}
              options={REPORT_FROM_LABELS}
              onChange={setFrom}
            />
            <ErrorText>{error}</ErrorText>
          </FieldGroup>
        </CardContent>
        <CardFooter>
          <Button type="submit" size="lg" disabled={busy || saved} focusableWhenDisabled>
            {saved ? "Saved" : "Save"}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

function ReceiptLimit() {
  const { profile, reload } = useProfile();
  const { data: storage } = useLoad(api.storage);
  const max = profile.maxReceiptDays;
  // The administrator can have lowered the limit since the user chose.
  const current =
    profile.receiptDays === null ? null : Math.min(profile.receiptDays, max ?? MAX_DAYS);
  const [days, setDays] = useState(String(current ?? ""));
  const { busy, error, run } = useAction();
  const receiptDays = days ? Number(days) : null;
  const saved = receiptDays === current;
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (saved) return;
    run(async () => api.setReceiptDays(receiptDays).then(reload));
  };
  return (
    <form onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Receipt cleanup</h2>
          </CardTitle>
          <CardDescription>
            Deletes the receipts of paid-out trips. The trip and its expenses stay, and the trip
            shows the date at least {RECEIPT_WARNING_DAYS} days ahead. Check how long you have to
            keep receipts first.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <InputField
              label="Days after the trip"
              type="number"
              inputMode="numeric"
              min={1}
              max={max ?? MAX_DAYS}
              value={days}
              onChange={(event) => setDays(event.target.value)}
            />
            <p className="text-muted-foreground">
              {max === null
                ? "Leave empty to keep receipts."
                : `Your administrator allows at most ${max} days, which also applies if you leave this empty.`}
            </p>
            {storage && (
              <p className="text-muted-foreground">
                Your receipts use {formatBytes(storage.used)} of {formatBytes(storage.limit)}.
              </p>
            )}
            <ErrorText>{error}</ErrorText>
          </FieldGroup>
        </CardContent>
        <CardFooter>
          <Button type="submit" size="lg" disabled={busy || saved} focusableWhenDisabled>
            {saved ? "Saved" : "Save"}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

interface CalendarFeedProps {
  /** While the feed is off, `mode` is the choice for the next link. */
  feed: FeedStatus;
  reload: () => Promise<void>;
  replace: (feed: FeedStatus) => void;
}

function CalendarFeed({ feed, reload, replace }: CalendarFeedProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { busy, error, run } = useAction();

  // The link is shown once, so take the user to it. Turning the feed off removes the button used.
  const panel = useFocusOnChange<HTMLElement>(feed.enabled && url);
  const createLink = () =>
    run(async () => {
      setUrl((await api.resetFeed(feed.mode)).url);
      setCopied(false);
      // With the mode that was sent: another one may have been picked in the meantime.
      replace({ enabled: true, mode: feed.mode, lastFetchedAt: null });
    });

  const changeMode = (mode: FeedMode) => {
    if (!feed.enabled) {
      replace({ ...feed, mode });
      return;
    }
    // Shows the new mode only once the link really uses it.
    run(async () => {
      try {
        await api.setFeedMode(mode);
      } catch (problem) {
        // The feed may have been turned off elsewhere.
        await reload();
        throw problem;
      }
      replace({ ...feed, mode });
    });
  };

  return (
    <section ref={panel} tabIndex={-1} className="outline-none">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Calendar subscription</h2>
          </CardTitle>
          <CardDescription>
            Your trips in any calendar app, updated as they change. Anyone with the link can read
            them, so treat it like a password.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <SelectField
              label="What the calendar shows"
              value={feed.mode}
              options={MODES}
              onChange={changeMode}
            />
            {feed.enabled && url && (
              // Not an alert: a screen reader would read the whole link aloud at once.
              <Alert role="note">
                <AlertTitle>Copy the link now. It is not shown again.</AlertTitle>
                <AlertDescription className="space-y-2">
                  {/* No webcal: link, because an app may open that without encryption. */}
                  <p>Add it as a new subscription in your calendar app.</p>
                  <code className="text-foreground block break-all">{url}</code>
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={busy}
                    focusableWhenDisabled
                    onClick={() =>
                      run(async () =>
                        navigator.clipboard.writeText(url).then(() => setCopied(true)),
                      )
                    }
                  >
                    {copied ? "Copied" : "Copy link"}
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            <ErrorText>{error}</ErrorText>
            {feed.enabled && (
              <p className="text-muted-foreground">
                {feed.lastFetchedAt !== null
                  ? `Last read ${new Date(feed.lastFetchedAt).toLocaleString()}`
                  : "Not read by a calendar app yet"}
              </p>
            )}
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex-wrap gap-3">
          {feed.enabled ? (
            <>
              <ConfirmButton
                variant="outline"
                size="lg"
                disabled={busy}
                focusableWhenDisabled
                title="Make a new link?"
                description="The current link stops working."
                action="Make new link"
                onConfirm={createLink}
              >
                New link
              </ConfirmButton>
              <ConfirmButton
                variant="destructive"
                size="lg"
                disabled={busy}
                focusableWhenDisabled
                title="Turn off the calendar subscription?"
                description="The current link stops working for good."
                action="Turn off link"
                onConfirm={() =>
                  run(async () => {
                    await api.disableFeed();
                    setUrl(null);
                    replace({ ...feed, enabled: false });
                  })
                }
              >
                Turn off
              </ConfirmButton>
            </>
          ) : (
            <Button size="lg" disabled={busy} focusableWhenDisabled onClick={createLink}>
              Turn on
            </Button>
          )}
        </CardFooter>
      </Card>
    </section>
  );
}
