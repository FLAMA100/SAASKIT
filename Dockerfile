# syntax=docker/dockerfile:1

# ============================================================================
# Production image for SaaSKit.
#
# Builds the Next.js "standalone" output (next.config.mjs → output:
# "standalone"), which bundles only the files the server needs, then runs it as
# a non-root user on a small Alpine base.
#
#   docker build -t saaskit --build-arg NEXT_PUBLIC_APP_URL=https://your-domain .
#   docker run -p 3000:3000 --env-file .env saaskit
#
# Runtime env (DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, gateway
# creds, …) is injected at `docker run` — never baked into the image. The one
# exception is NEXT_PUBLIC_APP_URL, which Next inlines into the bundle at build
# time and therefore must be passed as a --build-arg. See docs/DEPLOYMENT.md.
#
# This image does NOT run migrations on boot. Apply them against your
# production database separately: `pnpm db:migrate` (see docs/DEPLOYMENT.md).
# ============================================================================

FROM node:20-alpine AS base
ENV PNPM_HOME=/pnpm
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
WORKDIR /app

# ---- Dependencies (this layer is cached unless the lockfile changes) ----
FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# ---- Build ----
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_* values are inlined into the client bundle at build time, so the
# canonical app URL must be known here, not just at runtime. Defaults to
# localhost so the build never fails outright; pass --build-arg for the real
# domain.
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
# `next build` evaluates server modules at build time (e.g. the pino logger,
# which reads LOG_LEVEL). So the env must VALIDATE here — we can't simply
# SKIP_ENV_VALIDATION, because skipping also drops the Zod `.default(...)`
# values (LOG_LEVEL would become undefined and pino would throw). We pass
# throwaway placeholders for the server secrets INLINE on the build command —
# only to satisfy validation. They live solely in this RUN's shell: nothing
# is persisted as an image ENV layer. Real server env is read from the live
# process.env at runtime; only NEXT_PUBLIC_* is inlined into the bundle.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
    BETTER_AUTH_SECRET=build_time_placeholder_secret_value_at_least_32_chars \
    BETTER_AUTH_URL=http://localhost:3000 \
    pnpm build

# ---- Runner ----
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Run as an unprivileged user.
RUN addgroup -S nodejs && adduser -S nextjs -G nodejs

# The standalone server, plus the static assets and /public it can't trace.
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/public ./public

USER nextjs
EXPOSE 3000

# server.js is the standalone entrypoint emitted by `next build`.
CMD ["node", "server.js"]
