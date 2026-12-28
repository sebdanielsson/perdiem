# Runs perdiem on workerd, without Cloudflare. See docs/self-hosting.md.
# Not the slim image: the build starts workerd, which needs CA certificates.
FROM --platform=$BUILDPLATFORM node:26.15.1 AS build
WORKDIR /app
# renovate: datasource=npm depName=pnpm
ENV PNPM_VERSION=12.31.0
RUN npm install --global pnpm@$PNPM_VERSION
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ARG PERDIEM_RECEIPT_DAYS_DEFAULT= PERDIEM_RECEIPT_DAYS_MAX=
RUN pnpm build

FROM docker.io/cloudflare/workerd:1.20261223.1
COPY --from=build /app/.cloudflare/output/ /app/.cloudflare/output/
# R2 and static assets are experimental in workerd.
CMD ["--experimental", "--data-dir=/data"]
