import { defineConfig } from "oxfmt";

export default defineConfig({
  sortTailwindcss: {},
  sortPackageJson: true,
  printWidth: 100,
  ignorePatterns: [".claude/**", "CHANGELOG.md"],
});
