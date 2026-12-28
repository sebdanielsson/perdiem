import { defineConfig } from "oxlint";

export default defineConfig({
  // shadcn writes src/components/ui in its own style, and updates replace it.
  ignorePatterns: ["dist/**", ".wrangler/**", ".cloudflare/**", "src/components/ui/**"],
  plugins: [
    "eslint",
    "typescript",
    "unicorn",
    "oxc",
    "react",
    "jsx-a11y",
    "import",
    "promise",
    "vitest",
  ],
  categories: { correctness: "error", suspicious: "error", perf: "error" },
  rules: {
    "typescript/no-misused-promises": "error",
    "typescript/no-unsafe-argument": "error",
    "typescript/no-unsafe-assignment": "error",
    "typescript/no-unsafe-call": "error",
    "typescript/no-unsafe-member-access": "error",
    "typescript/no-unsafe-return": "error",
    "typescript/only-throw-error": "error",
    "typescript/switch-exhaustiveness-check": "error",
    "typescript/no-unnecessary-type-assertion": "error",
    "typescript/no-deprecated": "error",
    // An async function always returns a promise, so an error cannot escape `.catch`.
    "typescript/promise-function-async": "error",
    "typescript/use-unknown-in-catch-callback-variable": "error",
    "typescript/strict-boolean-expressions": [
      "error",
      { allowNullableString: true, allowNullableBoolean: true },
    ],
    "typescript/no-unnecessary-condition": "error",
    "react/exhaustive-deps": "error",
    // A second argument to `expect` is the message shown when it fails.
    "vitest/valid-expect": ["error", { maxArgs: 2 }],
    // Data from this app's own API and database is trusted to have its declared type.
    "typescript/no-unsafe-type-assertion": "off",
    // Small lists: clear code matters more than one copy an item.
    "oxc/no-map-spread": "off",
    "import/no-unassigned-import": ["error", { allow: ["**/*.css"] }],
    // `Link` gets its content through props.
    "jsx-a11y/anchor-has-content": "off",
    // `<Button render={<a href="…" />}>` puts the text in the link.
    "jsx-a11y/control-has-associated-label": "off",
    // The build adds the JSX import.
    "react/react-in-jsx-scope": "off",
    // Loops that await do so on purpose: uploads and deletions go one at a time.
    "no-await-in-loop": "off",
  },
  // `pnpm lint` is also the type check: oxlint reports TypeScript's own errors through tsrs.
  options: { typeAware: true, typeCheck: true },
});
