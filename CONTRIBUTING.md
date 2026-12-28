# Contributing

Thanks for helping. Bug reports, fixes and features are all welcome. For anything bigger than a small fix, open an issue first so we can agree on the approach.

- Follow the [quick start](README.md#quick-start), and read [how it works](docs/architecture.md).
- Run `pnpm check` before pushing. CI runs the same checks, and builds the app and the container.
- Add tests with the change. They run in the real Workers runtime.
- Use made-up names, trips and receipts in tests, screenshots and issues.
- Never write a tax rule, a rate or a limit from memory. Cite the official source and the year.

Pull request titles follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, ...): pull requests are squash-merged and release-please builds the changelog from the titles. Describe what changed and why, and how you tested it.

Report security problems privately; see [SECURITY.md](SECURITY.md).
