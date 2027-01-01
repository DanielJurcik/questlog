# Published for each architecture by .github/workflows/release.yml; Home Assistant downloads it.
# rootfs/app holds the prebuilt server bundle and web app (made by `npm run build:ha-app`), so the
# image needs no npm install and no build tools, and only copies files (run.sh is executable in git).
# The base image is named here in full; build.yaml is deprecated in Home Assistant 2026 (and a short
# name like "node:26-alpine" was rejected there, silently falling back to Home Assistant's own base).
FROM docker.io/library/node:26-alpine

WORKDIR /app
COPY rootfs/app/ /app/
COPY run.sh /run.sh

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    WEB_DIST=/app/web

CMD ["/run.sh"]
