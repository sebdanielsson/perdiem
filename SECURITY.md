# Security policy

## Supported versions

Security fixes go into the latest release. Upgrade to it before reporting, in case the problem is already fixed.

## Reporting a vulnerability

Report vulnerabilities privately through [GitHub's private vulnerability reporting](https://github.com/sebdanielsson/perdiem/security/advisories/new), not in a public issue. Include the version, whether it runs on Cloudflare or workerd, and the steps that show the problem. Remove secrets, calendar links and real receipts.

You'll get an answer within a week. Once a fix is released, the advisory is published with credit to you unless you'd rather stay anonymous.

[How it works](docs/architecture.md) describes what protects the data.

## Scope

In scope: sign-in and sessions, the separation between users, the calendar feed, receipt uploads and downloads, and the exported files.

Out of scope: the identity provider, Cloudflare and workerd themselves, and access by someone who was given a calendar link.
