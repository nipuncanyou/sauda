# One image runs everything: the server also serves the built client.
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter ./apps/web build

FROM node:22-alpine
ENV NODE_ENV=production PORT=4800
WORKDIR /app
COPY --from=build /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/server ./apps/server
COPY --from=build /app/apps/web/package.json ./apps/web/package.json
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=build /app/node_modules ./node_modules
USER node
EXPOSE 4800
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- "http://127.0.0.1:$PORT/health" || exit 1
WORKDIR /app/apps/server
# Not through pnpm: it would be downloaded again on every cold start.
CMD ["node", "--import", "tsx", "src/main.ts"]
