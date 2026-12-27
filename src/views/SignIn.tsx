import { api } from "../api.ts";
import { ErrorText } from "../components.tsx";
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
      <h1 className="text-3xl font-semibold tracking-tight">perdiem</h1>
      <p className="text-muted">Work trips, expenses and receipts in one place.</p>
      <ErrorText>{error ?? problem}</ErrorText>
      <a href={`/auth/login?returnTo=${returnTo}`} className="button button-primary">
        Sign in
      </a>
      {config?.devLogin && (
        <button
          type="button"
          className="button"
          aria-disabled={busy}
          onClick={() => run(async () => api.devSignIn().then(() => window.location.reload()))}
        >
          Continue as test user
        </button>
      )}
    </main>
  );
}
