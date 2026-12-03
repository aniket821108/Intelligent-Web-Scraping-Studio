FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm install --no-audit --no-fund

COPY shared ./shared
COPY server ./server
COPY client ./client

RUN npm run build \
  && npm prune --omit=dev --no-audit --no-fund \
  && node ./node_modules/playwright/cli.js install chromium --with-deps \
  && rm -rf /var/lib/apt/lists/* /root/.npm

RUN mkdir -p /app/exports

ENV NODE_ENV=production
ENV PORT=5000

EXPOSE 5000

CMD ["node", "server/dist/index.js"]
