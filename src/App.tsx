import { useEffect, useRef } from "react";
import { api, ApiError, session } from "./api.ts";
import { ErrorText } from "./components.tsx";
import { Alert, AlertAction, AlertDescription } from "./components/ui/alert.tsx";
import { Button } from "./components/ui/button.tsx";
import { Header } from "./Header.tsx";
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
      <Header profile={profile} />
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
    <div ref={status} tabIndex={-1} className="bg-background sticky top-0 z-10 outline-none">
      <output className="text-muted-foreground block text-sm">
        {active > 0 && "Uploading receipts…"}
      </output>
      {failures.length > 0 && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription className="wrap-anywhere">
            {`These receipts were not saved. ${failures.join(". ")}`}
          </AlertDescription>
          <AlertAction>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                dismissFailures();
                status.current?.focus({ preventScroll: true });
              }}
            >
              Dismiss
            </Button>
          </AlertAction>
        </Alert>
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
