# Deploy to Cloudflare

You need a Cloudflare account and an OpenID Connect provider, such as Pocket ID, Authentik or Keycloak.

## 1. Register the app with your provider

Create a confidential client that uses the authorization code flow with PKCE and accepts its secret in the request body (`client_secret_post`). Set the redirect URL to `https://<your address>/auth/callback`.

Everyone who can sign in to this client can use perdiem, so limit who may use it in the provider.

## 2. Create the bucket for receipts

R2 has to be turned on once in the Cloudflare dashboard. That asks for a payment method, even if you stay within the free amount.

```sh
pnpm install
pnpm exec cf auth login
pnpm exec cf r2 buckets create --name perdiem-receipts
```

Keep the bucket private. perdiem reads it through a binding, so it needs no public address.

## 3. Deploy

Put the settings in a file that git ignores, such as `.env.production`:

```ini
APP_URL=https://perdiem.example.com
SESSION_SECRET=<openssl rand -hex 32>
OIDC_ISSUER=https://id.example.com
OIDC_CLIENT_ID=<from the provider>
OIDC_CLIENT_SECRET=<from the provider>
```

```sh
PERDIEM_DOMAIN=perdiem.example.com pnpm exec cf deploy --secrets-file .env.production
```

`PERDIEM_DOMAIN` has to belong to a domain in your Cloudflare account. Cloudflare creates the DNS record and the certificate. Leave it out to use the Worker's `workers.dev` address.

Later deployments keep the settings, but not the domain: `PERDIEM_DOMAIN=perdiem.example.com pnpm run deploy`.

`APP_URL` has to match the address in the browser. Changing `SESSION_SECRET` signs everyone out.

### Limit how long receipts are kept

By default, receipts stay until a user deletes them or sets a limit under **Settings**. Two optional variables, set like `PERDIEM_DOMAIN` on every deployment, change that:

| Variable                       | Effect                                                                      |
| ------------------------------ | --------------------------------------------------------------------------- |
| `PERDIEM_RECEIPT_DAYS_DEFAULT` | The limit that new users start with. They can change or remove it.          |
| `PERDIEM_RECEIPT_DAYS_MAX`     | The longest limit for everyone, existing users too. They can only go lower. |

Both count days from the end of the trip. Only receipts of paid-out trips are deleted, and each trip shows the date at least 30 days ahead. A deployment without `PERDIEM_RECEIPT_DAYS_MAX` removes the maximum. After an upgrade from 0.1.0, users who had already signed out are covered from their next sign-in. Check how long your employer and the law require receipts to be kept before you set either.

## Deploy on push

[Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) can deploy every push to `main`. In the Cloudflare dashboard, open the Worker's build settings, connect the GitHub repository, and set:

| Setting        | Value                            |
| -------------- | -------------------------------- |
| Branch         | `main`                           |
| Build command  | `pnpm build`                     |
| Deploy command | `pnpm exec cf deploy --prebuilt` |
| Preview builds | Off                              |

Add `PERDIEM_DOMAIN`, and the receipt limits if you use them, as build variables. The Worker keeps its secrets, so deploy once by hand first. The Node.js and pnpm versions come from `.node-version` and `package.json`.

## Free plan

As of December 2026, the free plan includes the following. Check the linked pages for current numbers.

| Resource           | Included        | Source                                                                                 |
| ------------------ | --------------- | -------------------------------------------------------------------------------------- |
| Requests           | 100,000 a day   | [Workers](https://developers.cloudflare.com/workers/platform/pricing/)                 |
| CPU time           | 10 ms a request | [Workers](https://developers.cloudflare.com/workers/platform/pricing/)                 |
| Trips and expenses | 5 GB in total   | [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) |
| Receipts           | 10 GB           | [R2](https://developers.cloudflare.com/r2/pricing/)                                    |

perdiem limits each file to 15 MB and each user to 1 GB. R2 bills what goes over its free amount, so with ten or more users who fill their space, watch the usage.
