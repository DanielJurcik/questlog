# --- Build: server bundle + web app ---
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY web/package.json web/
COPY home-assistant/card/package.json home-assistant/card/
RUN npm ci --workspace backend --workspace web
COPY backend backend
COPY web web
RUN npm run build -w backend && npm run build -w web

# --- Runtime: one bundled file + static web files, no node_modules ---
FROM node:26-alpine
WORKDIR /app
COPY --from=build /app/backend/build ./build
COPY --from=build /app/web/dist ./web

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    DATABASE_PATH=/data/questlog.db \
    WEB_DIST=/app/web
VOLUME /data
EXPOSE 8080

USER node
# Lite mode + small young-generation heap: ~76 MB idle instead of ~118 MB.
CMD ["node", "--lite-mode", "--max-semi-space-size=1", "build/server.mjs"]
