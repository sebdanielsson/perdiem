import { exports } from "cloudflare:workers";
import { Hono, type Context } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import { defineMiddleware } from "hono/handler";
import * as oauth from "oauth4webapi";
import type { Identity, Profile } from "../shared/model.ts";
import { randomToken, sha256 } from "./crypto.ts";
import { downloadPicture } from "./picture.ts";
import type { Picture, UserStore } from "./user-store.ts";

const SESSION_SECONDS = 30 * 24 * 60 * 60;
const LOGIN_SECONDS = 10 * 60;

export interface AppEnv {
  Bindings: Env;
  Variables: { user: DurableObjectStub<UserStore>; profile: Profile };
}

interface PendingLogin {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
}

const isLocal = (env: Env) => ["localhost", "127.0.0.1"].includes(new URL(env.APP_URL).hostname);
export const devLoginEnabled = (env: Env) => env.DEV_LOGIN === "on" && isLocal(env);

function cookieOptions(env: Env, maxAge: number) {
  return {
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
    // Safari drops Secure cookies on http://localhost.
    secure: env.APP_URL.startsWith("https:"),
    maxAge,
  } as const;
}

/** A path in this app. Anything that a browser could read as another site becomes "/". */
export function safeReturnTo(path: string | undefined): string {
  return path !== undefined && /^\/(?![/\\])[^\\\p{Cc}]*$/u.test(path) ? path : "/";
}

function secret(env: Env): string {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters");
  }
  return env.SESSION_SECRET;
}

async function startSession(
  c: Context<AppEnv>,
  account: string,
  identity: Identity,
  picture: Picture | null,
): Promise<void> {
  const id = exports.UserStore.idFromName(account);
  const token = randomToken();
  await exports.UserStore.get(id).signIn(
    identity,
    picture,
    await sha256(token),
    Date.now() + SESSION_SECONDS * 1000,
  );
  await setSignedCookie(
    c,
    "session",
    `${id.toString()}.${token}`,
    secret(c.env),
    cookieOptions(c.env, SESSION_SECONDS),
  );
}

async function readSession(c: Context<AppEnv>) {
  const cookie = await getSignedCookie(c, secret(c.env), "session");
  if (typeof cookie !== "string") return null;
  const [id = "", token = ""] = cookie.split(".");
  let user: DurableObjectStub<UserStore>;
  try {
    user = exports.UserStore.get(exports.UserStore.idFromString(id));
  } catch {
    // The cookie is from another installation with the same secret.
    return null;
  }
  return { user, tokenHash: await sha256(token) };
}

export const requireUser = defineMiddleware<AppEnv>(async (c, next) => {
  const session = await readSession(c);
  const profile = session && (await session.user.session(session.tokenHash));
  if (!profile) return c.json({ error: "Sign in first" }, 401);
  c.set("user", session.user);
  c.set("profile", profile);
  return next();
});

/** Browsers send Origin with every request that is not a GET, so a missing one is refused too. */
export const sameOrigin = defineMiddleware<AppEnv>(async (c, next) => {
  const safe = c.req.method === "GET" || c.req.method === "HEAD";
  if (!safe && c.req.header("Origin") !== new URL(c.env.APP_URL).origin) {
    return c.json({ error: "Cross-site request" }, 403);
  }
  return next();
});

async function provider(env: Env) {
  const issuer = new URL(env.OIDC_ISSUER);
  const server = await oauth.processDiscoveryResponse(
    issuer,
    await oauth.discoveryRequest(issuer, { signal: AbortSignal.timeout(10_000) }),
  );
  const client: oauth.Client = { client_id: env.OIDC_CLIENT_ID };
  return { server, client, authentication: oauth.ClientSecretPost(env.OIDC_CLIENT_SECRET) };
}

/** Null, and a line in the log, if the provider cannot be reached. */
async function findProvider(env: Env) {
  return provider(env).catch((error: unknown) => {
    console.warn("Discovery failed", error instanceof Error ? error.message : error);
    return null;
  });
}

/** Claims can be missing, empty or of any type. */
const text = (claim: unknown) => (typeof claim === "string" && claim ? claim : null);

/** The page that was asked for, which shows the sign-in with this message. */
const failed = (returnTo: string) => `${returnTo.replace(/[?#].*/s, "")}?error=failed`;

const redirectUri = (env: Env) => new URL("/auth/callback", env.APP_URL).href;

export const auth = new Hono<AppEnv>()
  .use(sameOrigin)
  .get("/login", async (c) => {
    const returnTo = safeReturnTo(c.req.query("returnTo"));
    const found = await findProvider(c.env);
    if (!found?.server.authorization_endpoint) return c.redirect(failed(returnTo));
    const login: PendingLogin = {
      state: oauth.generateRandomState(),
      nonce: oauth.generateRandomNonce(),
      verifier: oauth.generateRandomCodeVerifier(),
      returnTo,
    };
    await setSignedCookie(
      c,
      "login",
      JSON.stringify(login),
      secret(c.env),
      cookieOptions(c.env, LOGIN_SECONDS),
    );
    const url = new URL(found.server.authorization_endpoint);
    // The endpoint may have parameters of its own, which have to stay (RFC 6749, section 3.1).
    const parameters = {
      client_id: found.client.client_id,
      redirect_uri: redirectUri(c.env),
      response_type: "code",
      scope: "openid profile",
      state: login.state,
      nonce: login.nonce,
      code_challenge: await oauth.calculatePKCECodeChallenge(login.verifier),
      code_challenge_method: "S256",
    };
    for (const [name, value] of Object.entries(parameters)) url.searchParams.set(name, value);
    return c.redirect(url.href);
  })
  .get("/callback", async (c) => {
    const cookie = await getSignedCookie(c, secret(c.env), "login");
    deleteCookie(c, "login", cookieOptions(c.env, 0));
    if (typeof cookie !== "string") return c.redirect("/?error=expired");
    const login = JSON.parse(cookie) as PendingLogin;
    const found = await findProvider(c.env);
    if (!found) return c.redirect(failed(login.returnTo));
    const { server, client, authentication } = found;
    let claims: oauth.IDToken | undefined;
    try {
      const parameters = oauth.validateAuthResponse(
        server,
        client,
        new URL(c.req.url),
        login.state,
      );
      const response = await oauth.authorizationCodeGrantRequest(
        server,
        client,
        authentication,
        parameters,
        redirectUri(c.env),
        login.verifier,
        { signal: AbortSignal.timeout(10_000) },
      );
      const tokens = await oauth.processAuthorizationCodeResponse(server, client, response, {
        expectedNonce: login.nonce,
        requireIdToken: true,
      });
      claims = oauth.getValidatedIdTokenClaims(tokens);
    } catch (error) {
      console.warn("Sign-in failed", error instanceof Error ? error.message : error);
      return c.redirect(failed(login.returnTo));
    }
    if (!claims) return c.redirect(failed(login.returnTo));
    const name = text(claims.name) ?? text(claims.preferred_username) ?? "Traveller";
    const identity = { name, firstName: text(claims.given_name) ?? name };
    const picture = await downloadPicture(text(claims.picture), server.issuer);
    await startSession(c, `${server.issuer} ${claims.sub}`, identity, picture);
    return c.redirect(login.returnTo);
  })
  .post("/dev", async (c) => {
    if (!devLoginEnabled(c.env)) return c.notFound();
    const identity = { name: "Test Traveller", firstName: "Test" };
    await startSession(c, "dev test-user", identity, null);
    return c.json({ ok: true });
  })
  .post("/logout", async (c) => {
    const session = await readSession(c);
    if (session) await session.user.signOut(session.tokenHash);
    deleteCookie(c, "session", cookieOptions(c.env, 0));
    return c.json({ ok: true });
  });
