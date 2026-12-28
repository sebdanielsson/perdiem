import { exports } from "cloudflare:workers";
import { Hono, type Context } from "hono";
import { secureHeaders } from "hono/secure-headers";
import type { z } from "zod";
import { MAX_RECEIPT_BYTES } from "../shared/model.ts";
import { auth, devLoginEnabled, requireUser, sameOrigin, type AppEnv } from "./auth.ts";
import { calendar } from "./calendar.ts";
import { randomToken, sha256 } from "./crypto.ts";
import { cleanFilename, contentDisposition, detectType } from "./receipts.ts";
import {
  expenseInput,
  feedInput,
  receiptCleanupInput,
  settingsInput,
  statusInput,
  tripInput,
} from "./validation.ts";

export { UserStore } from "./user-store.ts";

class InvalidInput extends Error {}

async function body<T extends z.ZodType>(c: Context<AppEnv>, schema: T): Promise<z.infer<T>> {
  const json = await c.req.json().catch(() => {
    throw new InvalidInput("The body is not JSON");
  });
  const result = schema.safeParse(json);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  if (!issue) throw new InvalidInput("Invalid input");
  // Messages from the rules in validation.ts are written for the user. Zod's own need the field.
  const field =
    issue.code === "custom" || issue.path.length === 0 ? "" : `${issue.path.join(".")}: `;
  throw new InvalidInput(field + issue.message);
}

const missing = (c: Context<AppEnv>) => c.json({ error: "Not found" }, 404);
const appOrigin = (env: Env) => new URL(env.APP_URL).origin;

function calendarFile(c: Context<AppEnv>, text: string) {
  return c.body(text, 200, { "Content-Type": "text/calendar; charset=utf-8" });
}

const api = new Hono<AppEnv>()
  .use(sameOrigin)
  .get("/config", (c) => c.json({ devLogin: devLoginEnabled(c.env) }))
  .use(requireUser)
  .get("/me", (c) => c.json(c.var.profile))
  .get("/picture", async (c) => {
    const picture = await c.var.user.picture();
    return picture
      ? c.body(picture.data, 200, { "Content-Type": picture.contentType })
      : missing(c);
  })
  .put("/settings", async (c) => {
    await c.var.user.updateSettings(await body(c, settingsInput));
    return c.json({ ok: true });
  })
  .put("/receipt-cleanup", async (c) => {
    const { receiptDays } = await body(c, receiptCleanupInput);
    const max = c.var.profile.maxReceiptDays;
    if (max !== null && receiptDays !== null && receiptDays > max) {
      return c.json({ error: `Your administrator allows at most ${max} days` }, 400);
    }
    await c.var.user.setReceiptDays(receiptDays);
    return c.json({ ok: true });
  })
  .get("/storage", async (c) => c.json(await c.var.user.storageUse()))

  .get("/trips", async (c) => c.json(await c.var.user.listTrips()))
  .post("/trips", async (c) => {
    const id = await c.var.user.createTrip(await body(c, tripInput));
    return c.json({ id }, 201);
  })
  .get("/trips/:trip", async (c) => {
    const trip = await c.var.user.getTrip(c.req.param("trip"));
    return trip ? c.json(trip) : missing(c);
  })
  .put("/trips/:trip", async (c) => {
    const updated = await c.var.user.updateTrip(c.req.param("trip"), await body(c, tripInput));
    return updated ? c.json({ ok: true }) : missing(c);
  })
  .put("/trips/:trip/status", async (c) => {
    const { status } = await body(c, statusInput);
    return (await c.var.user.setStatus(c.req.param("trip"), status))
      ? c.json({ ok: true })
      : missing(c);
  })
  .delete("/trips/:trip", async (c) => {
    return (await c.var.user.deleteTrip(c.req.param("trip"))) ? c.json({ ok: true }) : missing(c);
  })
  .get("/trips/:trip/calendar.ics", async (c) => {
    const trip = await c.var.user.getTrip(c.req.param("trip"));
    if (!trip) return missing(c);
    c.header("Content-Disposition", 'attachment; filename="trip.ics"');
    return calendarFile(c, calendar([trip], appOrigin(c.env), "full"));
  })

  .post("/trips/:trip/expenses", async (c) => {
    const id = await c.var.user.createExpense(c.req.param("trip"), await body(c, expenseInput));
    return id ? c.json({ id }, 201) : missing(c);
  })
  .put("/trips/:trip/expenses/:expense", async (c) => {
    const { trip, expense } = c.req.param();
    const updated = await c.var.user.updateExpense(trip, expense, await body(c, expenseInput));
    return updated ? c.json({ ok: true }) : missing(c);
  })
  .delete("/trips/:trip/expenses/:expense", async (c) => {
    const { trip, expense } = c.req.param();
    return (await c.var.user.deleteExpense(trip, expense)) ? c.json({ ok: true }) : missing(c);
  })

  // The body is the file itself; its name and expense are in the query.
  .post("/trips/:trip/receipts", async (c) => {
    // Without a length, the size is unknown until the whole body is in memory.
    const length = Number(c.req.header("Content-Length") ?? Number.NaN);
    if (Number.isNaN(length)) return c.json({ error: "Content-Length is required" }, 411);
    if (length > MAX_RECEIPT_BYTES) return c.json({ error: "The file is over 15 MB" }, 413);
    const file = await c.req.arrayBuffer();
    const contentType = detectType(new Uint8Array(file, 0, Math.min(file.byteLength, 16)));
    if (!contentType) return c.json({ error: "Use a photo (JPEG, PNG, WebP, HEIC) or a PDF" }, 415);
    const upload = await c.var.user.startUpload(c.req.param("trip"), {
      expenseId: c.req.query("expense") ?? null,
      filename: cleanFilename(c.req.query("filename")),
      contentType,
      size: file.byteLength,
    });
    if (!upload.ok) {
      return upload.reason === "quota"
        ? c.json({ error: "Your receipt storage is full" }, 413)
        : missing(c);
    }
    await c.env.RECEIPTS.put(upload.key, file, { httpMetadata: { contentType } });
    return (await c.var.user.finishUpload(upload.id)) ? c.json({ id: upload.id }, 201) : missing(c);
  })
  .get("/trips/:trip/receipts/:receipt", async (c) => {
    const { trip, receipt: id } = c.req.param();
    const receipt = await c.var.user.getReceipt(trip, id);
    const file = receipt && (await c.env.RECEIPTS.get(receipt.key));
    if (!file) return missing(c);
    return c.body(file.body, 200, {
      "Content-Type": receipt.contentType,
      "Content-Length": String(file.size),
      "Content-Disposition": contentDisposition(receipt.filename),
    });
  })
  .delete("/trips/:trip/receipts/:receipt", async (c) => {
    const { trip, receipt } = c.req.param();
    return (await c.var.user.deleteReceipt(trip, receipt)) ? c.json({ ok: true }) : missing(c);
  })

  .get("/feed", async (c) => c.json(await c.var.user.feedStatus()))
  // Turns the feed on, or gives it a new link. The link is only ever shown here.
  .post("/feed", async (c) => {
    const { mode } = await body(c, feedInput);
    const token = randomToken();
    await c.var.user.enableFeed(await sha256(token), mode);
    return c.json({ url: `${appOrigin(c.env)}/cal/${c.var.user.id.toString()}/${token}.ics` }, 201);
  })
  .patch("/feed", async (c) => {
    const { mode } = await body(c, feedInput);
    return (await c.var.user.setFeedMode(mode))
      ? c.json({ ok: true })
      : c.json({ error: "The calendar subscription is turned off" }, 404);
  })
  .delete("/feed", async (c) => {
    await c.var.user.disableFeed();
    return c.json({ ok: true });
  });

const app = new Hono<AppEnv>()
  .use(
    secureHeaders({
      referrerPolicy: "no-referrer",
      // Without includeSubDomains, which would also bind other services below this address.
      strictTransportSecurity: "max-age=15552000",
    }),
  )
  .use(async (c, next) => {
    await next();
    c.header("Cache-Control", "private, no-store");
    c.header("X-Robots-Tag", "noindex, nofollow");
  })
  .route("/auth", auth)
  .route("/api", api)
  // No cookie here: calendar apps only know the link, so the token in it is the password.
  .get("/cal/:user/:file{[\\w-]+\\.ics}", async (c) => {
    const { user, file } = c.req.param();
    let id: DurableObjectId;
    try {
      id = exports.UserStore.idFromString(user);
    } catch {
      return missing(c);
    }
    const feed = await exports.UserStore.get(id).readFeed(
      await sha256(file.slice(0, -".ics".length)),
    );
    return feed ? calendarFile(c, calendar(feed.trips, appOrigin(c.env), feed.mode)) : missing(c);
  })
  .notFound((c) => c.json({ error: "Not found" }, 404))
  .onError((error, c) => {
    if (error instanceof InvalidInput) return c.json({ error: error.message }, 400);
    // Not the URL: a feed's URL is its password.
    console.error(c.req.method, "request failed", error);
    return c.json({ error: "Something went wrong" }, 500);
  });

export default app;
