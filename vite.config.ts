import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { redact } from "@tanstack/redact/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    react(),
    // Replaces React in the browser with a smaller runtime. "nano" leaves out features such as
    // Suspense, portals, memo and error boundaries; turn one on here before you use it.
    redact({ environments: ["client"], preset: "nano", features: { context: true } }),
    tailwindcss(),
    cloudflare({ viteEnvironment: { name: "worker" } }),
  ],
  server: { port: 5173, strictPort: true },
  // The port in APP_URL. On another one, sign-in and every change would be refused.
  preview: { port: 5173, strictPort: true },
});
