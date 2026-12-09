# «Настенька» — production-образ (Next.js + Prisma).
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
# Публичный адрес фото подставляется в клиентский код при сборке
ARG NEXT_PUBLIC_IMAGES_BASE_URL=
ENV NEXT_PUBLIC_IMAGES_BASE_URL=$NEXT_PUBLIC_IMAGES_BASE_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 STORAGE_LOCAL_DIR=/app/var/uploads
# Полный node_modules нужен для prisma migrate, tsx-скриптов (create-admin, cron)
COPY --from=build --chown=node:node /app ./
RUN mkdir -p /app/var/uploads && chown -R node:node /app/var
USER node
EXPOSE 3000
# Миграции применяются при каждом старте (идемпотентно), затем — сервер
CMD ["sh", "-c", "npx prisma migrate deploy && npx next start -p ${PORT}"]
