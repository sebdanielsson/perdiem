import { defineConfig } from "oxfmt";

export default defineConfig({
  sortTailwindcss: {},
  sortPackageJson: true,
  printWidth: 100,
  // Release Please writes the last two in its own format.
  ignorePatterns: [
    ".claude/**",
    ".release-please-manifest.json",
    "CHANGELOG.md",
    // shadcn writes these in its own style, and updates replace them.
    "src/components/ui/**",
  ],
});
