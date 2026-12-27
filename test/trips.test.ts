import { env, exports } from "cloudflare:workers";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import { MAX_USER_BYTES, type TripDetail, type TripSummary } from "../shared/model.ts";
import { expense, PNG, receiptFiles, signIn, store, trip, type Client } from "./helpers.ts";

const detail = async (user: Client, id: string) =>
  (await user.get(`/api/trips/${id}`)).json<TripDetail>();

describe("trips", () => {
  it("are created, changed, listed with totals, and deleted", async () => {
    const user = await signIn("traveller");
    const id = await user.create("/api/trips", trip);
    await user.create(`/api/trips/${id}/expenses`, expense);
    await user.create(`/api/trips/${id}/expenses`, { ...expense, amount: 100, vat: null });
    await user.create(`/api/trips/${id}/expenses`, { ...expense, currency: "EUR", vat: null });
    await user.json("PUT", `/api/trips/${id}`, { ...trip, purpose: "Changed" });
    await user.json("PUT", `/api/trips/${id}/status`, { status: "reported" });

    const list = await (await user.get("/api/trips")).json<TripSummary[]>();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      purpose: "Changed",
      status: "reported",
      revision: 2,
      receiptCount: 0,
    });
    expect(list[0]?.totals).toEqual([
      { currency: "EUR", paidBy: "me", amount: 49_900 },
      { currency: "SEK", paidBy: "me", amount: 50_000 },
    ]);

    expect((await user.json("DELETE", `/api/trips/${id}`)).status).toBe(200);
    expect((await user.get(`/api/trips/${id}`)).status).toBe(404);
  });

  it.each([
    ["no title", { title: " " }, "Give the trip a title"],
    ["an impossible date", { startDate: "2026-02-30" }, "startDate: Invalid ISO date"],
    ["a mistyped year", { startDate: "0026-03-10" }, "Use a year from 2000 to 2099"],
    ["an end before the start", { endDate: "2026-03-09" }, "The trip must end after it starts"],
    [
      "an end at the start",
      { endDate: "2026-03-10", startTime: "10:00", endTime: "10:00" },
      "The trip must end after it starts",
    ],
    ["only one time", { startTime: "10:00" }, "Set both times, or neither"],
    ["an unknown time zone", { timeZone: "Mars/Olympus" }, "Unknown time zone"],
  ])("are refused with %s", async (_, change, error) => {
    const user = await signIn("careless");
    const response = await user.json("POST", "/api/trips", { ...trip, ...change });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error });
  });

  it("belong to one user", async () => {
    const owner = await signIn("owner");
    const other = await signIn("other");
    const id = await owner.create("/api/trips", trip);
    const expenseId = await owner.create(`/api/trips/${id}/expenses`, expense);
    const receipt = await upload(owner, id);
    expect(await (await other.get("/api/trips")).json()).toEqual([]);
    for (const [method, path, body] of [
      ["GET", `/api/trips/${id}`],
      ["PUT", `/api/trips/${id}`, trip],
      ["DELETE", `/api/trips/${id}`],
      ["GET", `/api/trips/${id}/calendar.ics`],
      ["POST", `/api/trips/${id}/expenses`, expense],
      ["PUT", `/api/trips/${id}/status`, { status: "reported" }],
      ["PUT", `/api/trips/${id}/expenses/${expenseId}`, expense],
      ["DELETE", `/api/trips/${id}/expenses/${expenseId}`],
      ["GET", `/api/trips/${id}/receipts/${receipt}`],
      ["DELETE", `/api/trips/${id}/receipts/${receipt}`],
    ] as const) {
      expect((await other.json(method, path, body)).status, `${method} ${path}`).toBe(404);
    }
    expect((await detail(owner, id)).receipts).toHaveLength(1);
  });
});

describe("expenses", () => {
  it("can be changed, but only through their own trip", async () => {
    const user = await signIn("editor");
    const id = await user.create("/api/trips", trip);
    const other = await user.create("/api/trips", trip);
    const expenseId = await user.create(`/api/trips/${id}/expenses`, expense);
    const changed = {
      date: "2026-03-11",
      category: "meals",
      description: "Dinner",
      amount: 12_345,
      vat: null,
      currency: "EUR",
      paidBy: "company",
    };
    const wrongTrip = `/api/trips/${other}/expenses/${expenseId}`;
    expect((await user.json("PUT", wrongTrip, changed)).status).toBe(404);
    const path = `/api/trips/${id}/expenses/${expenseId}`;
    expect((await user.json("PUT", path, changed)).status).toBe(200);
    expect((await detail(user, id)).expenses).toEqual([{ id: expenseId, ...changed }]);
  });

  it("are refused when they make no sense", async () => {
    const user = await signIn("fraud");
    const id = await user.create("/api/trips", trip);
    for (const change of [{ amount: -1 }, { amount: 1.5 }, { currency: "ABC" }, { vat: 50_000 }]) {
      const response = await user.json("POST", `/api/trips/${id}/expenses`, {
        ...expense,
        ...change,
      });
      expect(response.status, JSON.stringify(change)).toBe(400);
    }
  });

  it("leave their receipts on the trip when deleted", async () => {
    const user = await signIn("tidy");
    const id = await user.create("/api/trips", trip);
    const expenseId = await user.create(`/api/trips/${id}/expenses`, expense);
    await upload(user, id, `?filename=a.png&expense=${expenseId}`);
    expect((await detail(user, id)).receipts[0]?.expenseId).toBe(expenseId);
    await user.json("DELETE", `/api/trips/${id}/expenses/${expenseId}`);
    expect((await detail(user, id)).receipts[0]?.expenseId).toBeNull();
  });
});

async function upload(user: Client, tripId: string, query = "?filename=r.png", file = PNG) {
  const response = await user.send("POST", `/api/trips/${tripId}/receipts${query}`, file);
  expect(response.status).toBe(201);
  return (await response.json<{ id: string }>()).id;
}

describe("receipts", () => {
  it("are stored, served safely, and deleted with the file", async () => {
    const user = await signIn("collector");
    const id = await user.create("/api/trips", trip);
    const receipt = await upload(user, id, `?filename=${encodeURIComponent('kvitto "å"\r\n.png')}`);
    const response = await user.get(`/api/trips/${id}/receipts/${receipt}`);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Content-Disposition")).toBe(
      "inline; filename*=UTF-8''kvitto%20_%C3%A5___.png",
    );
    expect((await receiptFiles()).filter((key) => key.endsWith(receipt))).toHaveLength(1);
    await user.json("DELETE", `/api/trips/${id}/receipts/${receipt}`);
    expect((await receiptFiles()).filter((key) => key.endsWith(receipt))).toHaveLength(0);
  });

  it("lose their files when the trip is deleted", async () => {
    const user = await signIn("cleaner");
    const id = await user.create("/api/trips", trip);
    const receipts = [await upload(user, id), await upload(user, id)];
    await user.json("DELETE", `/api/trips/${id}`);
    const left = await receiptFiles();
    expect(left.filter((key) => receipts.some((receipt) => key.endsWith(receipt)))).toEqual([]);
  });

  it("are refused when they are not a photo or PDF, whatever they claim", async () => {
    const user = await signIn("sneaky");
    const id = await user.create("/api/trips", trip);
    const html = new TextEncoder().encode("<script>alert(1)</script>");
    const response = await user.send("POST", `/api/trips/${id}/receipts?filename=a.png`, html);
    expect(response.status).toBe(415);
  });

  it("are refused for a trip or an expense that they do not belong to", async () => {
    const user = await signIn("mixer");
    const id = await user.create("/api/trips", trip);
    const other = await user.create("/api/trips", trip);
    const expenseId = await user.create(`/api/trips/${other}/expenses`, expense);
    const path = `/api/trips/${id}/receipts?filename=a.png`;
    expect((await user.send("POST", `${path}&expense=${expenseId}`, PNG)).status).toBe(404);
    expect((await (await signIn("stranger")).send("POST", path, PNG)).status).toBe(404);
    expect((await detail(user, id)).receipts).toEqual([]);
  });

  it("are refused when their size is unknown", async () => {
    const user = await signIn("streamer");
    const id = await user.create("/api/trips", trip);
    // Not the stream of a Blob: workerd knows the length of that one.
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(PNG);
        controller.close();
      },
    });
    const response = await user.send("POST", `/api/trips/${id}/receipts?filename=a.png`, body);
    expect(response.status).toBe(411);
    expect((await detail(user, id)).receipts).toEqual([]);
  });

  it("are refused when they are too big", async () => {
    const user = await signIn("hoarder");
    const id = await user.create("/api/trips", trip);
    const file = new Uint8Array(15 * 1024 * 1024 + 1);
    file.set(PNG);
    const response = await user.send("POST", `/api/trips/${id}/receipts`, file);
    expect(response.status).toBe(413);
  });

  it("are refused when the user has no space left", async () => {
    const user = await signIn("full");
    const id = await user.create("/api/trips", trip);
    await upload(user, id);
    await runInDurableObject(store("full"), (_, state) => {
      state.storage.sql.exec("UPDATE receipts SET size = ?", MAX_USER_BYTES);
    });
    const response = await user.send("POST", `/api/trips/${id}/receipts?filename=b.png`, PNG);
    expect(response.status).toBe(413);
  });

  it("are deleted later when the bucket fails", async () => {
    const user = await signIn("unlucky");
    const id = await user.create("/api/trips", trip);
    const receipt = await upload(user, id);
    const stub = store("unlucky");
    const bucket = await runInDurableObject(stub, (instance) => {
      const { RECEIPTS } = instance["env"];
      return vi.spyOn(RECEIPTS, "delete").mockRejectedValueOnce(new Error("R2 is down"));
    });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await user.json("DELETE", `/api/trips/${id}/receipts/${receipt}`)).status).toBe(200);
    expect(errors).toHaveBeenCalledOnce();
    expect((await receiptFiles()).some((key) => key.endsWith(receipt))).toBe(true);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect((await receiptFiles()).some((key) => key.endsWith(receipt))).toBe(false);
    bucket.mockRestore();
    errors.mockRestore();
  });

  it("are cleaned up when an upload never finishes", async () => {
    const stub = exports.UserStore.get(exports.UserStore.idFromName("interrupted"));
    const tripId = await stub.createTrip(trip);
    const started = await stub.startUpload(tripId, {
      expenseId: null,
      filename: "a.png",
      contentType: "image/png",
      size: 12,
    });
    if (!started.ok) throw new Error(started.reason);
    await env.RECEIPTS.put(started.key, PNG);
    await runInDurableObject(stub, (_, state) => {
      state.storage.sql.exec("UPDATE receipts SET created_at = 0");
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await env.RECEIPTS.head(started.key)).toBeNull();
    expect(await stub.finishUpload(started.id)).toBe(false);
  });
});

it("deletes the file of an upload that outlives its trip and never finishes", async () => {
  const stub = exports.UserStore.get(exports.UserStore.idFromName("outlived"));
  const tripId = await stub.createTrip(trip);
  const started = await stub.startUpload(tripId, {
    expenseId: null,
    filename: "a.png",
    contentType: "image/png",
    size: 12,
  });
  if (!started.ok) throw new Error(started.reason);
  await stub.deleteTrip(tripId);
  await env.RECEIPTS.put(started.key, PNG);
  // Too early: the upload could still be running. The alarm has to come back.
  expect(await runDurableObjectAlarm(stub)).toBe(true);
  expect(await env.RECEIPTS.head(started.key)).not.toBeNull();
  await runInDurableObject(stub, (_, state) => {
    state.storage.sql.exec("UPDATE doomed_files SET delete_at = 1");
  });
  expect(await runDurableObjectAlarm(stub)).toBe(true);
  expect(await env.RECEIPTS.head(started.key)).toBeNull();
});

it("keeps the reporting deadline when the user signs in again", async () => {
  const user = await signIn("deadline");
  expect(await (await user.get("/api/me")).json()).toMatchObject({ reportDays: null });
  await user.json("PUT", "/api/settings", { reportDays: 65, reportFrom: "end" });
  const again = await signIn("deadline");
  expect(await (await again.get("/api/me")).json()).toMatchObject({
    reportDays: 65,
    reportFrom: "end",
  });
  expect(
    (await user.json("PUT", "/api/settings", { reportDays: 0, reportFrom: "end" })).status,
  ).toBe(400);
});

it.each([
  ["not json", "The body is not JSON"],
  ["[]", "Invalid input: expected object, received array"],
])("refuses the body %j with a clear message", async (body, error) => {
  const user = await signIn("malformed");
  const response = await user.send("POST", "/api/trips", body);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error });
});
