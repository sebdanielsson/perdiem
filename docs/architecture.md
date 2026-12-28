# How it works

| Part                                | Where                                                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Web app                             | React code in `src/` with shadcn components, run by TanStack Redact, a smaller runtime, and served as static files |
| API, sign-in and calendar feed      | Hono in `worker/`, one Worker                                                                                      |
| Trips, expenses, sessions           | `UserStore`, one SQLite Durable Object per user                                                                    |
| Receipts                            | A private R2 bucket                                                                                                |
| Types and rules that both sides use | `shared/`                                                                                                          |

There is no shared database. The user's issuer and subject from the identity provider name the user's Durable Object, so a request can only reach the data of the user who sent it.

## Sign-in

perdiem uses the authorization code flow with PKCE, state and nonce. The session is a signed cookie that holds a random token. The user's Durable Object stores only the token's hash, so signing out ends the session on the server too.

Requests that change something must come from the app's own origin.

At each sign-in, perdiem stores the user's name, first name and picture from the provider. It keeps its own copy of the picture, up to 1 MB, so the browser never contacts another server.

## Receipts

The Worker checks a file's first bytes, not its name, and accepts JPEG, PNG, WebP, HEIC and PDF. It stores the bytes unchanged and serves them only to their owner. When you delete a receipt, the Durable Object keeps it in a queue until R2 confirms that the file is gone.

With a limit on how long receipts are kept, a daily job in the Durable Object deletes the receipts of paid-out trips. It first stores the date on the trip, at least 30 days ahead, so that marking an old trip as paid out or shortening the limit never deletes anything at once. The job keeps running for users who no longer sign in, as long as they have receipts.

## Calendar feed

The feed is off until you turn it on. Calendar apps cannot sign in, so the link itself is the password: 256 random bits, of which perdiem stores only a hash. You see the link once, and a new link replaces the old one.

Whoever has the link can read the trips, including the calendar provider and apps with access to your calendar. The feed never contains amounts or receipts, and you can limit it to "Away" with the dates and times. Cloudflare's invocation logs and traces are off, because they would contain the link.

## Money

Amounts are whole numbers in the currency's minor unit, such as öre. The number of decimals comes from the ISO 4217 list in `shared/currencies.ts`, not from the browser, because browsers disagree on some currencies.

There are no tax rules or per diem rates in the code. If you add some, cite the authority's page and the year they apply to, and store them by year: they change.
