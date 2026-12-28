import { env, exports } from "cloudflare:workers";
import { vi } from "vitest";
import type { ExpenseInput, TripInput } from "../shared/model.ts";

export const ORIGIN = "https://perdiem.example";
const ISSUER = "https://id.example.com";

export const trip: TripInput = {
  title: "Conference",
  purpose: "Speak about platforms",
  destination: "Göteborg",
  lodging: "Hotel Example",
  notes: "",
  startDate: "2026-03-10",
  endDate: "2026-03-12",
  startTime: null,
  endTime: null,
  timeZone: "Europe/Stockholm",
};

export const expense: ExpenseInput = {
  date: "2026-03-10",
  category: "transport",
  description: "Train",
  amount: 49_900,
  vat: 2_824,
  currency: "SEK",
  paidBy: "me",
};

export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

/** The storage of a user who signed in with `signIn`. */
export const store = (subject: string) =>
  exports.UserStore.get(exports.UserStore.idFromName(`${ISSUER} ${subject}`));

export async function request(path: string, init?: RequestInit): Promise<Response> {
  return exports.default.fetch(new Request(ORIGIN + path, { redirect: "manual", ...init }));
}

const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, "");

/** Answers as the identity provider would, for one sign-in. */
export function mockProvider(claims: Record<string, unknown>, picture: BodyInit = PNG) {
  const tokenRequests: URLSearchParams[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const sent = new Request(input, init);
    if (sent.url === `${ISSUER}/.well-known/openid-configuration`) {
      return Response.json({
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize?tenant=work`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: `${ISSUER}/jwks`,
      });
    }
    if (sent.url === `${ISSUER}/token`) {
      tokenRequests.push(new URLSearchParams(await sent.text()));
      const now = Math.floor(Date.now() / 1000);
      const token = { iss: ISSUER, aud: "perdiem", iat: now, exp: now + 60, ...claims };
      return Response.json({
        access_token: "access",
        token_type: "bearer",
        id_token: `${encode({ alg: "RS256" })}.${encode(token)}.c2ln`,
      });
    }
    if (sent.url === `${ISSUER}/me.png`) return new Response(picture);
    throw new Error(`Unexpected request to ${sent.url}`);
  });
  return tokenRequests;
}

export const cookieOf = (response: Response, name: string) =>
  response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith(`${name}=`))
    ?.split(";")[0] ?? "";

export async function startLogin(returnTo = "/") {
  const response = await request(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
  return {
    url: new URL(response.headers.get("Location") ?? ""),
    cookie: cookieOf(response, "login"),
  };
}

export type Client = Awaited<ReturnType<typeof signIn>>;

/** Signs in through the whole OpenID Connect flow and returns a client with the session. */
export async function signIn(
  subject: string,
  extra: Record<string, unknown> = {},
  picture?: BodyInit,
) {
  const claims: Record<string, unknown> = { sub: subject, name: subject, ...extra };
  mockProvider(claims, picture);
  const { url, cookie } = await startLogin();
  claims.nonce = url.searchParams.get("nonce");
  const callback = await request(
    `/auth/callback?code=code&state=${url.searchParams.get("state")}`,
    { headers: { Cookie: cookie } },
  );
  vi.unstubAllGlobals();
  const session = cookieOf(callback, "session");
  const send = async (method: string, path: string, body?: BodyInit) =>
    request(path, { method, body, headers: { Cookie: session, Origin: ORIGIN } });
  return {
    session,
    send,
    get: async (path: string) => send("GET", path),
    json: async (method: string, path: string, body?: unknown) =>
      send(method, path, body === undefined ? undefined : JSON.stringify(body)),
    async create(path: string, body: unknown): Promise<string> {
      const response = await send("POST", path, JSON.stringify(body));
      if (response.status !== 201) throw new Error(await response.text());
      return (await response.json<{ id: string }>()).id;
    },
  };
}

export const receiptFiles = async () => (await env.RECEIPTS.list()).objects.map(({ key }) => key);
