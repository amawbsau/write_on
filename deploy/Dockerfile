# syntax=docker/dockerfile:1
# The hosted drafti.ng's images (docs/adr/0006; deploy/RUNBOOK.md), built from the repository's
# root: docker compose -f deploy/compose.yaml build. Two targets share one base: `server` (the
# last, so a plain `docker build` makes it) and `pdf`, the compile worker, which adds TeX Live.
# Each holds the server's code, its pinned dependencies, the committed write_on.html and drawing/ beside it; never a
# key, a setting or any data. Node's major version follows .node-version; the tag and digest are
# pinned (RUNBOOK.md, "Upgrading" says how to move them), and TeX Live comes from the Debian
# release that base is built on (bookworm), so it moves with the base.
FROM node:22.24.0-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS app

ENV NODE_ENV=production
WORKDIR /app/server

# Dependencies first, from the server's own lockfile, so a code change reuses this layer.
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY server/*.js ./
COPY server/lib ./lib
COPY write_on.html /app/write_on.html
# The drawing bundle, served from the app's own origin when a drawing is opened (docs/adr/0044).
COPY drawing /app/drawing

# The database, the backups and the compile worker's socket live on volumes, owned by the
# unprivileged user.
RUN mkdir -p /data /backups /run/write_on-pdf && chown node:node /data /backups /run/write_on-pdf \
  && chmod 700 /data /backups /run/write_on-pdf

ENV WRITE_ON_PAGE=/app/write_on.html
ENV WRITE_ON_DRAWING=/app/drawing
ENV WRITE_ON_PDF_SOCKET=/run/write_on-pdf/pdf.sock
USER node

# The compile worker (docs/adr/0006, amendment "PDF from LaTeX"; server/pdf-worker.js): TeX Live
# for the page's article and Tufte exports (tufte-latex is in -latex-extra; lmodern and
# cm-super-minimal give the article's and the Tufte classes' fonts as outlines, so nothing is
# made at compile time). Compose runs it with no network, no data and no keys.
FROM app AS pdf
USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    texlive-latex-base texlive-latex-recommended texlive-latex-extra texlive-fonts-recommended \
    lmodern cm-super-minimal \
  && rm -rf /var/lib/apt/lists/* /usr/share/doc/* /usr/share/man/*
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "require('node:http').get({ socketPath: process.env.WRITE_ON_PDF_SOCKET, path: '/health' }, function (r) { process.exit(r.statusCode === 200 ? 0 : 1); }).on('error', function () { process.exit(1); })"]
CMD ["node", "pdf-worker.js"]

# The server.
FROM app AS server
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/api/health').then(function (r) { process.exit(r.ok ? 0 : 1); }, function () { process.exit(1); })"]
CMD ["node", "main.js"]
