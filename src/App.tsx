import { useEffect, useRef } from "react";
import { api, ApiError, session } from "./api.ts";
import { ErrorText, Link } from "./components.tsx";
import { useLoad, usePath, useTitle } from "./hooks.ts";
import { ProfileContext } from "./profile.ts";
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
  if (error instanceof ApiError && error.status === 401) return <SignIn />;
  return (
    <div className="mx-auto max-w-3xl px-4 pb-16">
      <header className="flex items-center justify-between py-4">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          perdiem
        </Link>
        <Link href="/settings" className="text-muted flex min-h-11 items-center text-sm">
          {profile?.name ?? "Settings"}
        </Link>
      </header>
      <ErrorText>{error?.message}</ErrorText>
      {profile && (
        <ProfileContext value={{ profile, reload }}>
          <Main />
        </ProfileContext>
      )}
    </div>
  );
}

function Main() {
  const path = usePath();
  const main = useRef<HTMLElement>(null);
  const shown = useRef(path);
  // The link that was followed is gone, so move focus to the new page.
  useEffect(() => {
    if (shown.current !== path) main.current?.focus();
    shown.current = path;
  }, [path]);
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
