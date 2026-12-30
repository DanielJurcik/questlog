FROM node:26-alpine

WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
RUN npm ci --omit=dev --workspace backend

COPY backend/src backend/src

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    DATABASE_PATH=/data/questlog.db
VOLUME /data
EXPOSE 8080

USER node
CMD ["node", "backend/src/server.ts"]
