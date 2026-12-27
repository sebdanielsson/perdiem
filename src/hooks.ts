import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";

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

/** Names the page in the browser tab and history, and for screen readers. */
export function useTitle(title: string | undefined): void {
  useEffect(() => {
    document.title = title ? `${title} · perdiem` : "perdiem";
  }, [title]);
}

/** Focuses an element when `view` changes, because the control that was used is gone. */
export function useFocusOnChange<T extends HTMLElement>(view: unknown): RefObject<T | null> {
  const element = useRef<T>(null);
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current !== view) element.current?.focus({ preventScroll: true });
    shown.current = view;
  }, [view]);
  return element;
}

const toError = (thrown: unknown) => (thrown instanceof Error ? thrown : new Error(String(thrown)));

type Loaded<T> = { data?: T; error?: Error };

/** Loads on mount and on `reload`. `load` must be stable: pass a module function or a callback. */
export function useLoad<T>(
  load: () => Promise<T>,
): Loaded<T> & { reload: () => Promise<void>; replace: (data: T) => void } {
  const [state, setState] = useState<Loaded<T>>({});
  const latest = useRef(0);
  const reload = useCallback(async () => {
    // Loads can overlap. Only the one that started last may change what is on screen.
    const number = ++latest.current;
    const show = (next: (previous: Loaded<T>) => Loaded<T>) => {
      if (number === latest.current) setState(next);
    };
    await load().then(
      (data) => show(() => ({ data })),
      // What is on screen stays, such as a link that is only shown once.
      (error: unknown) => show((previous) => ({ ...previous, error: toError(error) })),
    );
  }, [load]);
  useEffect(() => {
    void reload();
  }, [reload]);
  /** Shows what an action is known to have changed, without loading it again. */
  const replace = useCallback((data: T) => {
    latest.current += 1;
    setState({ data });
  }, []);
  return { ...state, reload, replace };
}

/**
 * Runs one action at a time and keeps its error for display. Give the button that starts it
 * `aria-disabled`: with `disabled` it would lose keyboard focus.
 */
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
