import { useEffect } from "react";
import { api, ApiError, session } from "./api.ts";
import { ErrorText, Link } from "./components.tsx";
import { useLoad, usePath } from "./hooks.ts";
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
      <main>
        <ErrorText>{error?.message}</ErrorText>
        {profile && (
          <ProfileContext value={{ profile, reload }}>
            <Page />
          </ProfileContext>
        )}
      </main>
    </div>
  );
}

function Page() {
  const path = usePath();
  if (path === "/") return <Trips />;
  if (path === "/new") return <NewTrip />;
  if (path === "/settings") return <Settings />;
  const id = /^\/trips\/([\w-]+)$/.exec(path)?.[1];
  if (id) return <Trip key={id} id={id} />;
  return <p>This page does not exist.</p>;
}
