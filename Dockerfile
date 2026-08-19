# -------------------------------------------------------------
# Stage 1: Build Frontend and Server
# -------------------------------------------------------------
FROM node:20-bookworm-slim AS builder

WORKDIR /app

# Install build dependencies
COPY package*.json ./
RUN npm ci

# Copy source files
COPY tsconfig*.json vite.config.ts tailwind.config.js postcss.config.js ./
COPY client/ ./client/
COPY src/ ./src/

# Build client and server
RUN npm run build

# -------------------------------------------------------------
# Stage 2: Production Runner with Playwright Chromium
# -------------------------------------------------------------
FROM mcr.microsoft.com/playwright:v1.50.1-noble

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
ENV DATA_DIR=/app/data
ENV AUTH_DIR=/app/data/baileys_auth
ENV DOWNLOADS_DIR=/app/data/downloads
ENV PLAYWRIGHT_HEADLESS=true

# Copy package files and install production dependencies
COPY package*.json ./
RUN npm ci --only=production

# Copy compiled assets from builder stage
COPY --from=builder /app/dist ./dist

# Create persistent data directories
RUN mkdir -p /app/data /app/data/baileys_auth /app/data/downloads

EXPOSE 3000

VOLUME ["/app/data"]

CMD ["node", "dist/index.js"]
