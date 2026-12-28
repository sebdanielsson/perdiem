import { describe, expect, it } from "vitest";
import type { FeedStatus, Trip } from "../shared/model.ts";
import { calendar, zonedTime } from "../worker/calendar.ts";
import { expense, ORIGIN, PNG, request, signIn, trip } from "./helpers.ts";

const stored: Trip = {
  ...trip,
  status: "not_reported",
  id: "id-1",
  revision: 3,
  updatedAt: Date.UTC(2026, 0, 2, 3, 4, 5),
  receiptsKeptUntil: null,
  receiptsDeletedOn: null,
};
const unfold = (text: string) => text.replaceAll("\r\n ", "").split("\r\n");

describe("calendar files", () => {
  it("end an all-day trip after its last day", () => {
    const lines = unfold(calendar([stored], ORIGIN, "full"));
    expect(lines).toContain("DTSTART;VALUE=DATE:20260310");
    expect(lines).toContain("DTEND;VALUE=DATE:20260313");
    expect(lines).toContain("SEQUENCE:3");
    expect(lines).toContain("DTSTAMP:20260102T030405Z");
    expect(lines).toContain(`URL:${ORIGIN}/trips/id-1`);
  });

  it("use the trip's time zone, across daylight saving", () => {
    const timed = {
      ...stored,
      startDate: "2026-03-28",
      endDate: "2026-03-29",
      startTime: "08:00",
      endTime: "17:30",
    };
    const lines = unfold(calendar([timed], ORIGIN, "full"));
    expect(lines).toContain("DTSTART:20260328T070000Z");
    expect(lines).toContain("DTEND:20260329T153000Z");
    expect(zonedTime("2026-01-01", "00:30", "Asia/Tokyo").toISOString()).toBe(
      "2025-12-31T15:30:00.000Z",
    );
  });

  it("keep tabs, but no other control characters", () => {
    const text = calendar([{ ...stored, title: "Room\t201\0\x07" }], ORIGIN, "full");
    expect(unfold(text)).toContain("SUMMARY:Room\t201");
  });

  it("escape text, so that it cannot add properties", () => {
    const text = calendar(
      [{ ...stored, title: "A, B; C\\D\r\nATTENDEE:x", notes: "one\ntwo" }],
      ORIGIN,
      "full",
    );
    expect(unfold(text)).toContain("SUMMARY:A\\, B\\; C\\\\D\\nATTENDEE:x");
    expect(unfold(text).some((line) => line.startsWith("ATTENDEE"))).toBe(false);
  });

  it("fold lines at 75 bytes without splitting a character", () => {
    const text = calendar([{ ...stored, notes: "åäö🚆".repeat(60) }], ORIGIN, "full");
    for (const line of text.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(unfold(text).join()).toContain("åäö🚆".repeat(60));
  });

  it("say only when, in away mode", () => {
    const text = calendar([{ ...stored, notes: "secret" }], ORIGIN, "away");
    expect(text).toContain("SUMMARY:Away");
    for (const word of ["Work", "Conference", "platforms", "Göteborg", "Hotel", "secret", "URL"]) {
      expect(text).not.toContain(word);
    }
  });
});

it("lets the owner download one trip", async () => {
  const user = await signIn("downloader");
  const id = await user.create("/api/trips", trip);
  await user.create("/api/trips", { ...trip, title: "Another trip" });
  const response = await user.get(`/api/trips/${id}/calendar.ics`);
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
  expect(response.headers.get("Content-Disposition")).toMatch(/^attachment/);
  expect(response.headers.get("Strict-Transport-Security")).toBe("max-age=15552000");
  const lines = unfold(await response.text());
  expect(lines.filter((line) => line.startsWith("SUMMARY"))).toEqual(["SUMMARY:Conference"]);
});

describe("the calendar feed", () => {
  it("is off until turned on, and works without a session", async () => {
    const user = await signIn("subscriber");
    const id = await user.create("/api/trips", trip);
    await user.create(`/api/trips/${id}/expenses`, { ...expense, description: "Expensive wine" });
    await user.send("POST", `/api/trips/${id}/receipts?filename=wine.png`, PNG);
    expect(await (await user.get("/api/feed")).json()).toMatchObject({ enabled: false });

    const { url } = await (
      await user.json("POST", "/api/feed", { mode: "full" })
    ).json<{ url: string }>();
    const response = await request(new URL(url).pathname);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const text = await response.text();
    expect(text).toContain("SUMMARY:Conference");
    // The random trip id could contain the digits of the amount.
    expect(unfold(text).join("\n").replaceAll(id, "")).not.toMatch(/wine|499|ATTACH/);
    const status = await (await user.get("/api/feed")).json<FeedStatus>();
    expect(status.lastFetchedAt).toBeGreaterThan(0);
  });

  it("changes mode without a new link, and stops when reset or turned off", async () => {
    const user = await signIn("resetter");
    await user.create("/api/trips", trip);
    const enable = async () => {
      const response = await user.json("POST", "/api/feed", { mode: "full" });
      return new URL((await response.json<{ url: string }>()).url).pathname;
    };
    const first = await enable();
    await user.json("PATCH", "/api/feed", { mode: "away" });
    const away = await (await request(first)).text();
    expect(away).toContain("SUMMARY:Away");
    expect(away).toContain("SEQUENCE:1");
    const second = await enable();
    expect((await request(first)).status).toBe(404);
    expect((await request(second)).status).toBe(200);
    await user.json("DELETE", "/api/feed");
    expect((await request(second)).status).toBe(404);
    expect((await user.json("PATCH", "/api/feed", { mode: "away" })).status).toBe(404);
  });

  it("does not answer to made-up links", async () => {
    expect((await request("/cal/nobody/token.ics")).status).toBe(404);
    expect((await request(`/cal/${"0".repeat(64)}/token.ics`)).status).toBe(404);
  });
});
