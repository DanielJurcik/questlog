# --- Build the web app ---
FROM node:26-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY web/package.json web/
RUN npm ci --workspace web
COPY web web
RUN npm run build -w web

# --- Runtime: API + built web app on one port ---
FROM node:26-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
RUN npm ci --omit=dev --workspace backend

COPY backend/src backend/src
COPY --from=web /app/web/dist web/dist

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    DATABASE_PATH=/data/questlog.db \
    WEB_DIST=/app/web/dist
VOLUME /data
EXPOSE 8080

USER node
CMD ["node", "backend/src/server.ts"]
