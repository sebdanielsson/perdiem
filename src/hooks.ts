import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

const subscribe = (listener: () => void) => {
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
};

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

export function navigate(path: string): void {
  window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

const toError = (thrown: unknown) => (thrown instanceof Error ? thrown : new Error(String(thrown)));

type Loaded<T> = { data?: T; error?: Error };

/** Loads on mount and on `reload`. `load` must be stable: pass a module function or a callback. */
export function useLoad<T>(load: () => Promise<T>): Loaded<T> & { reload: () => Promise<void> } {
  const [state, setState] = useState<Loaded<T>>({});
  const reload = useCallback(
    async () =>
      load().then(
        (data) => setState({ data }),
        // What is on screen stays, such as a link that is only shown once.
        (error: unknown) => setState((previous) => ({ ...previous, error: toError(error) })),
      ),
    [load],
  );
  useEffect(() => {
    let current = true;
    load().then(
      (data) => current && setState({ data }),
      (error: unknown) => current && setState({ error: toError(error) }),
    );
    return () => {
      current = false;
    };
  }, [load]);
  return { ...state, reload };
}

/** Runs one action at a time and keeps its error for display. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    // A promise also catches what `action` throws before it returns one.
    new Promise((resolve) => resolve(action()))
      .catch((problem: unknown) =>
        setError(problem instanceof Error ? problem.message : "Something went wrong"),
      )
      .finally(() => setBusy(false));
  };
  return { busy, error, run };
}
