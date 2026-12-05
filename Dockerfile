FROM node:22-trixie-slim@sha256:f0960f8dc047f358e3fb428f36ccba21732194fa5f0cac849f401e63e62fb9e6 AS build
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
COPY package.json package-lock.json ./
RUN npm ci --no-audit \
    && npx playwright install --only-shell chromium \
    && find /opt/browsers -mindepth 1 -maxdepth 1 -type d ! -name 'chromium_headless_shell-*' -exec rm -rf '{}' +
COPY LICENSE ./
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
COPY web ./web
COPY scripts ./scripts
COPY docs ./docs
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit

FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0
# Playwright's Debian 13 Chromium library set plus Workpane's preview fonts.
# The preview runs headless and does not record video.
RUN apt-get update \
    && apt-get upgrade -y \
    && apt-get install -y --no-install-recommends \
      ca-certificates fonts-liberation fonts-noto-cjk fonts-noto-color-emoji \
      libasound2t64 libatk-bridge2.0-0t64 libatk1.0-0t64 libatspi2.0-0t64 \
      libcairo2 libcups2t64 libdbus-1-3 libdrm2 libfontconfig1 libfreetype6 \
      libgbm1 libglib2.0-0t64 libnspr4 libnss3 libpango-1.0-0 libstdc++6 \
      libx11-6 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 \
      libxkbcommon0 libxrandr2 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 1000 node \
    && useradd --uid 1000 --gid node --create-home node \
    && install -d -m 0700 -o node -g node /data /preview
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /usr/local/LICENSE /usr/local/share/doc/node/LICENSE
COPY --from=build /opt/browsers /opt/browsers
COPY --from=build /app /app
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
USER node
