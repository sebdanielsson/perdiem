import { defineConfig } from "oxfmt";

export default defineConfig({
  experimentalTailwindcss: {},
  experimentalSortPackageJson: true,
  printWidth: 100,
  ignorePatterns: [".claude/**", "CHANGELOG.md"],
});
