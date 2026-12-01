FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@10.26.2 --activate
WORKDIR /app
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:22-alpine AS run
RUN corepack enable && corepack prepare pnpm@10.26.2 --activate
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3001
ENV DB_PATH=/app/data/octo.db
WORKDIR /app/apps/server
COPY --from=build /app ./
VOLUME ["/app/data"]
EXPOSE 3001
CMD ["node", "dist/index.js"]
