import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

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
