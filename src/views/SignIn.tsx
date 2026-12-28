import { api } from "../api.ts";
import { ErrorText } from "../components.tsx";
import { Button } from "../components/ui/button.tsx";
import { Logo } from "../Header.tsx";
import { useAction, useLoad, useTitle } from "../hooks.ts";

const ERRORS: Record<string, string> = {
  expired: "The sign-in took too long. Try again.",
  failed: "The sign-in did not work. Try again.",
};

export function SignIn() {
  useTitle("Sign in");
  const { data: config } = useLoad(api.config);
  const { busy, error, run } = useAction();
  const problem = ERRORS[new URLSearchParams(window.location.search).get("error") ?? ""];
  const returnTo = encodeURIComponent(window.location.pathname);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-6">
      <h1>
        <Logo />
      </h1>
      <p className="text-muted-foreground text-sm">
        Work trips, expenses and receipts in one place.
      </p>
      <ErrorText>{error ?? problem}</ErrorText>
      <Button size="lg" render={<a href={`/auth/login?returnTo=${returnTo}`} />}>
        Sign in
      </Button>
      {config?.devLogin && (
        <Button
          variant="outline"
          size="lg"
          disabled={busy}
          focusableWhenDisabled
          onClick={() => run(async () => api.devSignIn().then(() => window.location.reload()))}
        >
          Continue as test user
        </Button>
      )}
    </main>
  );
}
