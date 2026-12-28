import { env } from "cloudflare:workers";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { generateSignedCookie } from "hono/cookie";
import { afterEach, describe, expect, it, vi } from "vitest";
import { safeReturnTo } from "../worker/auth.ts";
import {
  cookieOf,
  mockProvider,
  ORIGIN,
  PNG,
  request,
  signIn,
  startLogin,
  store,
  trip,
} from "./helpers.ts";

afterEach(() => vi.unstubAllGlobals());

describe("sign-in", () => {
  it("sends the browser to the provider with PKCE, state and nonce", async () => {
    mockProvider({});
    const { url } = await startLogin();
    expect(url.origin + url.pathname).toBe("https://id.example.com/authorize");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      tenant: "work",
      client_id: "perdiem",
      redirect_uri: `${ORIGIN}/auth/callback`,
      response_type: "code",
      code_challenge_method: "S256",
    });
    for (const name of ["state", "nonce", "code_challenge"]) {
      expect(url.searchParams.get(name)?.length).toBeGreaterThan(20);
    }
  });

  it("returns to the sign-in page when the provider is down", async () => {
    mockProvider({});
    const { url, cookie } = await startLogin("/trips/1?tab=x");
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
    const callback = `/auth/callback?code=abc&state=${url.searchParams.get("state")}`;
    for (const path of ["/auth/login?returnTo=/trips/1", callback]) {
      const response = await request(path, { headers: { Cookie: cookie } });
      expect(response.headers.get("Location"), path).toBe("/trips/1?error=failed");
    }
    expect(warnings).toHaveBeenCalledTimes(2);
    warnings.mockRestore();
  });

  it("exchanges the code and starts a session", async () => {
    const claims: Record<string, unknown> = { sub: "1", name: "Ada" };
    const tokenRequests = mockProvider(claims);
    const { url, cookie } = await startLogin("/trips/1");
    claims.nonce = url.searchParams.get("nonce");
    const response = await request(
      `/auth/callback?code=abc&state=${url.searchParams.get("state")}`,
      {
        headers: { Cookie: cookie },
      },
    );
    expect(response.headers.get("Location")).toBe("/trips/1");
    expect(tokenRequests[0]?.get("code")).toBe("abc");
    expect(tokenRequests[0]?.get("code_verifier")).toBeTruthy();
    const setCookie = response.headers.getSetCookie().find((value) => value.startsWith("session="));
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    const me = await request("/api/me", { headers: { Cookie: cookieOf(response, "session") } });
    expect(await me.json()).toEqual({
      name: "Ada",
      firstName: "Ada",
      hasPicture: false,
      receiptDays: null,
      maxReceiptDays: null,
      reportDays: null,
      reportFrom: "start",
    });
  });

  it.each([
    ["another state", { state: "wrong" }, {}],
    ["another nonce", {}, { nonce: "wrong" }],
    ["another audience", {}, { aud: "other-app" }],
    ["an expired token", {}, { exp: 1000 }],
  ])("refuses %s", async (_, query: { state?: string }, wrong) => {
    const claims: Record<string, unknown> = { sub: "1" };
    mockProvider(claims);
    const { url, cookie } = await startLogin();
    Object.assign(claims, { nonce: url.searchParams.get("nonce") }, wrong);
    const state = query.state ?? url.searchParams.get("state");
    const response = await request(`/auth/callback?code=abc&state=${state}`, {
      headers: { Cookie: cookie },
    });
    expect(response.headers.get("Location")).toBe("/?error=failed");
    expect(cookieOf(response, "session")).toBe("");
  });

  it("refuses a callback in a browser that did not start the sign-in", async () => {
    const response = await request("/auth/callback?code=abc&state=x");
    expect(response.headers.get("Location")).toBe("/?error=expired");
  });

  it("only returns to paths in the app", () => {
    expect(safeReturnTo("/trips/1?x=y")).toBe("/trips/1?x=y");
    for (const path of ["//evil.example", "/\\evil.example", "https://evil.example", "/a\n", ""]) {
      expect(safeReturnTo(path)).toBe("/");
    }
  });

  it("has no test sign-in unless the app runs on localhost", async () => {
    const response = await request("/auth/dev", { method: "POST", headers: { Origin: ORIGIN } });
    expect(response.status).toBe(404);
  });
});

describe("profile", () => {
  const picture = "https://id.example.com/me.png";

  it("has the first name and a copy of the picture", async () => {
    const user = await signIn("ada", { name: "Ada Lovelace", given_name: "Ada", picture });
    expect(await (await user.get("/api/me")).json()).toMatchObject({
      name: "Ada Lovelace",
      firstName: "Ada",
      hasPicture: true,
    });
    const response = await user.get("/api/picture");
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG);
    expect((await request("/api/picture")).status).toBe(401);
  });

  it("loses the picture when the provider has none any more", async () => {
    await signIn("former", { picture });
    const user = await signIn("former");
    expect(await (await user.get("/api/me")).json()).toMatchObject({ hasPicture: false });
    expect((await user.get("/api/picture")).status).toBe(404);
  });

  it.each([
    ["not an image", picture, "<svg onload='alert(1)'/>"],
    ["too large", picture, new Blob([PNG, new Uint8Array(1_000_000)])],
    ["unreachable", "https://id.example.com/gone.png", PNG],
    ["on an unencrypted address", "http://other.example/me.png", PNG],
    ["not an address", "me.png", PNG],
    ["not a string", 1, PNG],
  ])("still signs in when the picture is %s", async (_, address, content) => {
    const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
    const user = await signIn("plain", { picture: address }, content);
    expect(await (await user.get("/api/me")).json()).toMatchObject({ hasPicture: false });
    warnings.mockRestore();
  });
});

describe("sessions", () => {
  it("are required", async () => {
    expect((await request("/api/trips")).status).toBe(401);
  });

  it("cannot be forged", async () => {
    const { session } = await signIn("forge");
    const tampered = session.replace(/=(.)/, (_, first) => `=${first === "0" ? "1" : "0"}`);
    expect((await request("/api/me", { headers: { Cookie: session } })).status).toBe(200);
    expect((await request("/api/me", { headers: { Cookie: tampered } })).status).toBe(401);
  });

  it("end on the server when signing out", async () => {
    const user = await signIn("leaver");
    expect((await user.json("POST", "/auth/logout")).status).toBe(200);
    expect((await user.get("/api/me")).status).toBe(401);
  });

  it("expire", async () => {
    const user = await signIn("sleeper");
    await runInDurableObject(store("sleeper"), (_, state) => {
      state.storage.sql.exec("UPDATE sessions SET expires_at = ?", Date.now() - 1);
    });
    expect((await user.get("/api/me")).status).toBe(401);
    expect(await runDurableObjectAlarm(store("sleeper"))).toBe(true);
    await runInDurableObject(store("sleeper"), (_, state) => {
      expect(state.storage.sql.exec("SELECT * FROM sessions").toArray()).toEqual([]);
    });
  });

  it("do not let other sites make changes", async () => {
    const { session } = await signIn("target");
    for (const origin of ["https://evil.example", undefined]) {
      const response = await request("/api/trips", {
        method: "POST",
        body: JSON.stringify(trip),
        headers: { Cookie: session, ...(origin && { Origin: origin }) },
      });
      expect(response.status).toBe(403);
    }
  });
});

it("treats a session from another installation as signed out", async () => {
  const value = `${"0".repeat(64)}.token`;
  const cookie = await generateSignedCookie("session", value, env.SESSION_SECRET);
  const headers = { Cookie: cookie.split(";")[0] ?? "", Origin: ORIGIN };
  expect((await request("/api/me", { headers })).status).toBe(401);
  const response = await request("/auth/logout", { method: "POST", headers });
  expect(response.status).toBe(200);
  expect(cookieOf(response, "session")).toBe("session=");
});
