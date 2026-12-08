# Production image (PR-1). Node.js 24 LTS; node:sqlite is built in, so no native build step.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npx nuxt prepare && npx nuxt build

FROM node:24-alpine
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 \
    NUXT_DATABASE_PATH=/data/pcx.sqlite NUXT_MIGRATIONS_DIR=/app/migrations
WORKDIR /app
COPY --from=build /app/.output ./.output
COPY --from=build /app/server/db/migrations ./migrations
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/package.json ./package.json
RUN mkdir -p /data /backups && chown -R node:node /data /backups
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
# node gets SIGTERM directly (no shell), so Nitro closes the database and stops cleanly
CMD ["node", ".output/server/index.mjs"]
