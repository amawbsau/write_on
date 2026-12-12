# syntax=docker/dockerfile:1
# The hosted Write_On's server (docs/adr/0006; deploy/RUNBOOK.md). Built from the repository's
# root: docker compose -f deploy/compose.yaml build. The image holds the server's code, its
# pinned dependencies and the committed write_on.html; never a key, a setting or any data.
# Node's major version follows .node-version; the tag and digest are pinned (RUNBOOK.md,
# "Upgrading" says how to move them).
FROM node:22.24.0-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070

ENV NODE_ENV=production
WORKDIR /app/server

# Dependencies first, from the server's own lockfile, so a code change reuses this layer.
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY server/*.js ./
COPY server/lib ./lib
COPY write_on.html /app/write_on.html

# The database and the backups live on volumes, owned by the unprivileged user.
RUN mkdir -p /data /backups && chown node:node /data /backups && chmod 700 /data /backups

ENV WRITE_ON_PAGE=/app/write_on.html
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/api/health').then(function (r) { process.exit(r.ok ? 0 : 1); }, function () { process.exit(1); })"]
CMD ["node", "main.js"]
