FROM node:22-alpine

WORKDIR /app

# Copy workspace manifests for reproducible dependency installation
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

RUN npm ci --omit=dev --include-workspace-root -w backend

# Copy backend source only (no .env files)
COPY backend/src ./backend/src

WORKDIR /app/backend

ENV NODE_ENV=production
ENV PORT=5001

EXPOSE 5001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5001/api/v1/auth/me').then(r => process.exit(r.status < 500 ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
