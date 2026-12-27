import { useEffect, useRef } from "react";
import { api, ApiError, session } from "./api.ts";
import { ErrorText, Link } from "./components.tsx";
import { useFocusOnChange, useLoad, usePath, useTitle } from "./hooks.ts";
import { ProfileContext } from "./profile.ts";
import { dismissFailures, useUploads } from "./uploads.ts";
import { Settings } from "./views/Settings.tsx";
import { SignIn } from "./views/SignIn.tsx";
import { NewTrip, Trip } from "./views/Trip.tsx";
import { Trips } from "./views/Trips.tsx";

export function App() {
  const { data: profile, error, reload } = useLoad(api.me);
  useEffect(() => {
    const check = () => void reload();
    session.addEventListener("ended", check);
    return () => session.removeEventListener("ended", check);
  }, [reload]);
  if (error instanceof ApiError && error.status === 401) {
    return (
      <>
        <div className="mx-auto max-w-3xl px-4 pt-4">
          <UploadStatus />
        </div>
        <SignIn />
      </>
    );
  }
  return (
    <div className="mx-auto max-w-3xl px-4 pb-16">
      <header className="flex items-center justify-between py-4">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          perdiem
        </Link>
        <Link
          href="/settings"
          aria-label={profile ? `${profile.name}, settings` : undefined}
          className="text-muted flex min-h-11 items-center text-sm"
        >
          {profile?.name ?? "Settings"}
        </Link>
      </header>
      <UploadStatus />
      <ErrorText>{error?.message}</ErrorText>
      {profile && (
        <ProfileContext value={{ profile, reload }}>
          <Main />
        </ProfileContext>
      )}
    </div>
  );
}

function UploadStatus() {
  const { active, failures } = useUploads();
  const status = useRef<HTMLDivElement>(null);
  return (
    <div ref={status} tabIndex={-1} className="bg-page sticky top-0 z-10 outline-none">
      <output className="text-muted block text-sm">{active > 0 && "Uploading receipts…"}</output>
      {failures.length > 0 && (
        <div className="border-danger mb-4 flex items-center gap-3 rounded-lg border p-3">
          <div className="min-w-0 grow break-words">
            <ErrorText>{`These receipts were not saved. ${failures.join(". ")}`}</ErrorText>
          </div>
          <button
            type="button"
            className="button shrink-0"
            onClick={() => {
              dismissFailures();
              status.current?.focus({ preventScroll: true });
            }}
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

function Main() {
  const path = usePath();
  const main = useFocusOnChange<HTMLElement>(path);
  return (
    <main ref={main} tabIndex={-1} className="outline-none">
      <Page path={path} />
    </main>
  );
}

function Page({ path }: { path: string }) {
  if (path === "/") return <Trips />;
  if (path === "/new") return <NewTrip />;
  if (path === "/settings") return <Settings />;
  const id = /^\/trips\/([\w-]+)$/.exec(path)?.[1];
  if (id) return <Trip key={id} id={id} />;
  return <NotFound />;
}

function NotFound() {
  useTitle("Not found");
  return <p>This page does not exist.</p>;
}
