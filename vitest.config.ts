import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      config: true,
      miniflare: {
        bindings: {
          APP_URL: "https://perdiem.example",
          SESSION_SECRET: "test-secret-test-secret-test-secret",
          OIDC_ISSUER: "https://id.example.com",
          OIDC_CLIENT_ID: "perdiem",
          OIDC_CLIENT_SECRET: "client-secret",
        },
      },
    }),
  ],
  test: { include: ["test/**/*.test.ts"] },
});
