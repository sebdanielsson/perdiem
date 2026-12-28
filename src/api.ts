import type {
  ExpenseInput,
  FeedMode,
  FeedStatus,
  Settings,
  Status,
  StorageUse,
  Profile,
  TripDetail,
  TripInput,
  TripSummary,
} from "../shared/model.ts";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Tells the app when the session has ended. */
export const session = new EventTarget();

async function request(method: string, path: string, body?: BodyInit): Promise<Response> {
  const response = await fetch(path, { method, body }).catch((error: unknown) => {
    throw new Error("Could not reach the server", { cause: error });
  });
  if (response.ok) return response;
  if (response.status === 401 && path !== "/api/me") session.dispatchEvent(new Event("ended"));
  const problem = (await response.json().catch(() => null)) as { error?: string } | null;
  throw new ApiError(response.status, problem?.error ?? `The server answered ${response.status}`);
}

const call = async <T>(method: string, path: string, body?: BodyInit) =>
  (await (await request(method, path, body)).json()) as T;

const send = async <T>(method: string, path: string, body?: unknown) =>
  call<T>(method, path, body === undefined ? undefined : JSON.stringify(body));

const tripPath = (id: string) => `/api/trips/${encodeURIComponent(id)}`;

export const api = {
  config: async () => call<{ devLogin: boolean }>("GET", "/api/config"),
  me: async () => call<Profile>("GET", "/api/me"),
  updateSettings: async (settings: Settings) => send("PUT", "/api/settings", settings),
  setReceiptDays: async (receiptDays: number | null) =>
    send("PUT", "/api/receipt-cleanup", { receiptDays }),
  storage: async () => call<StorageUse>("GET", "/api/storage"),
  devSignIn: async () => call("POST", "/auth/dev"),
  signOut: async () => call("POST", "/auth/logout"),

  trips: async () => call<TripSummary[]>("GET", "/api/trips"),
  trip: async (id: string) => call<TripDetail>("GET", tripPath(id)),
  createTrip: async (trip: TripInput) => send<{ id: string }>("POST", "/api/trips", trip),
  updateTrip: async (id: string, trip: TripInput) => send("PUT", tripPath(id), trip),
  setStatus: async (id: string, status: Status) =>
    send("PUT", `${tripPath(id)}/status`, { status }),
  deleteTrip: async (id: string) => send("DELETE", tripPath(id)),

  createExpense: async (trip: string, expense: ExpenseInput) =>
    send<{ id: string }>("POST", `${tripPath(trip)}/expenses`, expense),
  updateExpense: async (trip: string, id: string, expense: ExpenseInput) =>
    send("PUT", `${tripPath(trip)}/expenses/${id}`, expense),
  deleteExpense: async (trip: string, id: string) =>
    send("DELETE", `${tripPath(trip)}/expenses/${id}`),

  async uploadReceipt(trip: string, file: File, expense: string | null) {
    const query = new URLSearchParams({ filename: file.name });
    if (expense) query.set("expense", expense);
    return call<{ id: string }>("POST", `${tripPath(trip)}/receipts?${query}`, file);
  },
  receipt: async (trip: string, id: string) =>
    (await request("GET", api.receiptUrl(trip, id))).arrayBuffer(),
  receiptUrl: (trip: string, id: string) => `${tripPath(trip)}/receipts/${id}`,
  deleteReceipt: async (trip: string, id: string) =>
    send("DELETE", `${tripPath(trip)}/receipts/${id}`),

  calendarUrl: (trip: string) => `${tripPath(trip)}/calendar.ics`,
  feed: async () => call<FeedStatus>("GET", "/api/feed"),
  resetFeed: async (mode: FeedMode) => send<{ url: string }>("POST", "/api/feed", { mode }),
  setFeedMode: async (mode: FeedMode) => send("PATCH", "/api/feed", { mode }),
  disableFeed: async () => send("DELETE", "/api/feed"),
};
