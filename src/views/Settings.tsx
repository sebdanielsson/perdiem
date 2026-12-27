import { useState, type SubmitEvent } from "react";
import type { FeedMode, FeedStatus } from "../../shared/model.ts";
import { api } from "../api.ts";
import { ErrorText, Field, Select } from "../components.tsx";
import { useAction, useFocusOnChange, useLoad, useTitle } from "../hooks.ts";
import { REPORT_FROM_LABELS } from "../labels.ts";
import { useProfile } from "../profile.ts";
import { useUploads } from "../uploads.ts";

const MODES: Record<FeedMode, string> = {
  full: "All but expenses and receipts",
  away: "Only “Away” with dates and times",
};

export function Settings() {
  useTitle("Settings");
  const { data: feed, error, reload, replace } = useLoad(api.feed);
  const { busy, error: signOutError, run } = useAction();
  const uploading = useUploads().active > 0;
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <ReportLimit />
      <ErrorText>{error?.message}</ErrorText>
      {feed && <CalendarFeed feed={feed} reload={reload} replace={replace} />}
      <button
        type="button"
        className="button"
        // Without the session, the receipts that are still on their way would be refused.
        aria-disabled={busy || uploading}
        onClick={() => {
          if (!uploading) run(async () => api.signOut().then(() => window.location.assign("/")));
        }}
      >
        Sign out
      </button>
      <ErrorText>{signOutError}</ErrorText>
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
    <form onSubmit={submit} className="border-line bg-card space-y-4 rounded-lg border p-4">
      <div>
        <h2 className="text-lg font-semibold">Reporting deadline</h2>
        <p className="text-muted mt-1 text-sm">
          Your employer decides how soon you must report a trip’s expenses. Leave the days empty for
          no deadline.
        </p>
      </div>
      <Field label="Days">
        <input
          className="field"
          type="number"
          inputMode="numeric"
          min={1}
          max={3650}
          value={days}
          onChange={(event) => setDays(event.target.value)}
        />
      </Field>
      <Field label="Counted from">
        <Select value={from} options={REPORT_FROM_LABELS} onChange={setFrom} />
      </Field>
      <ErrorText>{error}</ErrorText>
      <button type="submit" className="button" aria-disabled={busy || saved}>
        {saved ? "Saved" : "Save"}
      </button>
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

  return (
    <section
      ref={panel}
      tabIndex={-1}
      className="border-line bg-card space-y-4 rounded-lg border p-4 outline-none"
    >
      <div>
        <h2 className="text-lg font-semibold">Calendar subscription</h2>
        <p className="text-muted mt-1 text-sm">
          Your trips in any calendar app, updated as they change. Anyone with the link can read
          them, so treat it like a password.
        </p>
      </div>
      <Field label="What the calendar shows">
        <Select
          value={feed.mode}
          options={MODES}
          onChange={(mode) => {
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
          }}
        />
      </Field>
      {feed.enabled && url && (
        <div className="bg-tint space-y-3 rounded-md p-3">
          <p className="text-sm font-medium">Copy the link now. It is not shown again.</p>
          {/* No webcal: link, because an app may open that without encryption. */}
          <p className="text-sm">Add it as a new subscription in your calendar app.</p>
          <code className="block text-xs break-all">{url}</code>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="button"
              aria-disabled={busy}
              onClick={() =>
                run(async () => navigator.clipboard.writeText(url).then(() => setCopied(true)))
              }
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      {feed.enabled ? (
        <>
          <p className="text-muted text-sm">
            {feed.lastFetchedAt !== null
              ? `Last read ${new Date(feed.lastFetchedAt).toLocaleString()}`
              : "Not read by a calendar app yet"}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="button"
              aria-disabled={busy}
              onClick={() => {
                if (!busy && window.confirm("Make a new link? The current one stops working."))
                  createLink();
              }}
            >
              New link
            </button>
            <button
              type="button"
              className="button button-danger"
              aria-disabled={busy}
              onClick={() => {
                if (busy || !window.confirm("Turn off? The current link stops working for good."))
                  return;
                run(async () => {
                  await api.disableFeed();
                  setUrl(null);
                  replace({ ...feed, enabled: false });
                });
              }}
            >
              Turn off
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className="button button-primary"
          aria-disabled={busy}
          onClick={createLink}
        >
          Turn on
        </button>
      )}
    </section>
  );
}
