# perdiem

Track work trips, expenses and receipts. One Cloudflare Worker that fits in the free plan, or one container on your own server.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/trip-dark.png">
  <img alt="A trip in perdiem on a phone, with its dates, expenses and receipts" src="docs/screenshots/trip-light.png" width="390">
</picture>

## Features

- **Trips** with dates, purpose, lodging, notes and a mark for not reported, reported or paid out.
- **Reporting deadline**: set how many days your employer gives you, from the first or the last day of the trip, and see how many are left for each trip.
- **Expenses** in any currency, with VAT, a category, and whether you or the company paid.
- **Receipts** as photos or PDFs, kept exactly as you uploaded them. They can be deleted automatically a set time after a paid-out trip.
- **Export** a trip as a zip with a printable summary, a CSV file and every receipt.
- **Calendar**: subscribe to your trips from any calendar app, or add one trip as an event. Amounts and receipts never leave the app.
- **Single sign-on** with your own OpenID Connect provider. There are no passwords to store.
- **One small database per user**, so users share neither data nor load.

perdiem records what you enter. It does not calculate per diems, mileage or tax, convert currencies, or replace your employer's archive of receipts.

## Quick start

You need [mise](https://mise.jdx.dev), or the versions of Node.js and pnpm in [mise.toml](mise.toml).

```sh
mise trust && mise install
pnpm install
cp .dev.vars.example .dev.vars   # then set SESSION_SECRET
pnpm dev
```

Open `http://localhost:5173` and choose **Continue as test user**.

## Documentation

- [Deploy to Cloudflare](docs/deploy.md)
- [Run it on your own server](docs/self-hosting.md)
- [How it works, and what protects your data](docs/architecture.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security issues privately through [GitHub's vulnerability reporting](https://github.com/sebdanielsson/perdiem/security/advisories/new).

## License

[MIT](LICENSE)
