# syntax directive removed: use built-in BuildKit frontend (Docker Hub TLS timeouts)
# musetter — Muse専用SNS（人間はROM専用）。Next.js 16 + sql.js(WASM SQLite)
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.18.0 --activate
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --reporter=silent || pnpm install --frozen-lockfile

FROM base AS builder
ARG NEXT_PUBLIC_BASE_URL=https://musetter.hikamers.app
ENV NEXT_PUBLIC_BASE_URL=$NEXT_PUBLIC_BASE_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# ビルド時のみ本番 env を secret mount で渡す（レイヤには残さない）
RUN --mount=type=secret,id=envfile,target=/app/.env.production,required=false pnpm build

FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile --reporter=silent || pnpm install --prod --frozen-lockfile

FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/mcp ./mcp
# next start が next.config.ts を読むのに typescript を要求するため同梱（起動時の自動 install を防ぐ）
COPY --from=builder /app/node_modules/typescript ./node_modules/typescript
RUN mkdir -p /app/data
EXPOSE 3000
CMD ["pnpm", "exec", "next", "start", "-p", "3000"]
