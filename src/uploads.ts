import { useEffect, useRef, useSyncExternalStore } from "react";
import { MAX_RECEIPT_BYTES } from "../shared/model.ts";
import { api } from "./api.ts";

interface Uploads {
  active: number;
  finished: number;
  failures: string[];
}

// Outside the views, so that leaving the trip does not hide an upload or its failure.
let uploads: Uploads = { active: 0, finished: 0, failures: [] };
const listeners = new Set<() => void>();

const warn = (event: BeforeUnloadEvent) => event.preventDefault();

function update(change: Partial<Uploads>): void {
  uploads = { ...uploads, ...change };
  // The browser asks before it closes the page and stops the uploads.
  if (uploads.active > 0) window.addEventListener("beforeunload", warn);
  else window.removeEventListener("beforeunload", warn);
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useUploads(): Uploads {
  return useSyncExternalStore(subscribe, () => uploads);
}

/** Calls `reload` each time an upload ends. */
export function useReloadAfterUpload(reload: () => Promise<void>): void {
  const { finished } = useUploads();
  const seen = useRef(finished);
  useEffect(() => {
    if (seen.current !== finished) void reload();
    seen.current = finished;
  }, [finished, reload]);
}

export const dismissFailures = () => update({ failures: [] });

/** Tries every file. The failures are in `useUploads`. */
export async function uploadReceipts(
  trip: string,
  files: File[],
  expense: string | null,
): Promise<void> {
  update({ active: uploads.active + files.length });
  for (const file of files) {
    let failures: string[] = [];
    try {
      // The server checks too, but only after the phone has sent the file.
      if (file.size > MAX_RECEIPT_BYTES) throw new Error("The file is over 15 MB");
      await api.uploadReceipt(trip, file, expense);
    } catch (problem) {
      failures = [`${file.name}: ${problem instanceof Error ? problem.message : "failed"}`];
    }
    update({
      active: uploads.active - 1,
      finished: uploads.finished + 1,
      failures: [...uploads.failures, ...failures],
    });
  }
}
