FROM node:22-slim

WORKDIR /app

# Copy package manifests first for layer caching
COPY package*.json ./
RUN npm ci --omit=dev=false

# Copy source and build frontend bundle
COPY . .
RUN npm run build

# Ensure data directory exists for SQLite persistence
RUN mkdir -p /data

ENV NODE_ENV=production
ENV PORT=3000
ENV AI_PROVIDER=openrouter
ENV OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
ENV OPENROUTER_MODEL=openrouter/free
ENV DB_PATH=/data/incidentproof.db

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "start"]
