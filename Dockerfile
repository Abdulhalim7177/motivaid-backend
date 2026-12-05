# MotivAid API. Build: docker build -t motivaid-api .
# Run: docker run -p 3000:3000 --env-file .env.production motivaid-api
# The container applies pending migrations, then starts the API.

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
# Prisma CLI (for `migrate deploy`) is a dev dependency, so install just it, pinned to the client's version.
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./
RUN npm install --no-save --no-audit --no-fund prisma@$(node -p "require('./package-lock.json').packages['node_modules/@prisma/client'].version") \
 && chown -R node:node /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:${PORT}/health || exit 1
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
