import { bindings, defineConfig, exports } from "cf/config";
import { MAX_DAYS } from "./shared/model.ts";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

/** Whole days, or empty. A typing mistake must stop the deployment: this setting deletes files. */
function receiptDays(name: string): string {
  const value = process.env[name] ?? "";
  if (value && !(/^[1-9]\d*$/.test(value) && Number(value) <= MAX_DAYS)) {
    throw new Error(`${name} must be a whole number of days from 1 to ${MAX_DAYS}`);
  }
  return value;
}

const receiptDaysDefault = receiptDays("PERDIEM_RECEIPT_DAYS_DEFAULT");
const receiptDaysMax = receiptDays("PERDIEM_RECEIPT_DAYS_MAX");
if (receiptDaysDefault && receiptDaysMax && Number(receiptDaysDefault) > Number(receiptDaysMax)) {
  throw new Error("PERDIEM_RECEIPT_DAYS_DEFAULT cannot exceed PERDIEM_RECEIPT_DAYS_MAX");
}

export default defineConfig(({ mode }) => ({
  worker: {
    name: "perdiem",
    entrypoint,
    compatibilityDate: "2026-12-01",
    // Set when deploying, so that each installation keeps its own address out of the repository.
    domains: process.env.PERDIEM_DOMAIN ? [process.env.PERDIEM_DOMAIN] : [],
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*", "/auth/*", "/cal/*"],
    },
    env: {
      RECEIPTS: bindings.r2({ name: "perdiem-receipts" }),
      // These differ per installation: .dev.vars locally, `cf workers secrets` when deployed.
      APP_URL: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
      OIDC_ISSUER: bindings.secret(),
      OIDC_CLIENT_ID: bindings.secret(),
      OIDC_CLIENT_SECRET: bindings.secret(),
      // How long receipts of paid-out trips are kept: for new users, and at most for everyone.
      RECEIPT_DAYS_DEFAULT: bindings.text(receiptDaysDefault),
      RECEIPT_DAYS_MAX: bindings.text(receiptDaysMax),
      // Turns on "Continue as test user". Never in a production build.
      DEV_LOGIN: bindings.text(mode === "development" || mode === "test" ? "on" : "off"),
    },
    exports: {
      UserStore: exports.durableObject({ storage: "sqlite" }),
    },
    observability: {
      enabled: true,
      // Invocation logs and traces contain request URLs, and a calendar feed's URL is its password.
      logs: { invocationLogs: false },
      traces: { enabled: false },
    },
  },
}));
