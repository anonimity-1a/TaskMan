FROM node:20-bookworm-slim AS builder

WORKDIR /app

ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1

COPY package.json package-lock.json ./

# Leave NODE_ENV unset. npm ci skips devDependencies when it is
# "production", and the vite binary is required for the build below.
# The lockfile was written by npm 10.9 on Windows. An older npm exits
# 146 (EBADPLATFORM) instead of skipping optional native packages that
# belong to another system, such as Tailwind's Windows oxide binary.
RUN npm install -g npm@10.9.3 \
 && npm ci --no-audit --no-fund \
 || { code=$?; if [ "$code" -eq 146 ]; then npm install --no-audit --no-fund; else exit "$code"; fi; }

COPY . .
RUN npm run build

FROM node:20-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5173
ENV TASKMAN_DATA=/data/taskman.json
ENV TASKMAN_LEGACY=/data/document.json

COPY package.json package-lock.json ./
RUN npm install -g npm@10.9.3 \
 && npm ci --omit=dev --no-audit --no-fund \
 || { code=$?; if [ "$code" -eq 146 ]; then npm install --omit=dev --no-audit --no-fund; else exit "$code"; fi; }

COPY --from=builder /app/dist ./dist
COPY server ./server
COPY src ./src

EXPOSE 5173

CMD ["node", "server/index.mjs"]
