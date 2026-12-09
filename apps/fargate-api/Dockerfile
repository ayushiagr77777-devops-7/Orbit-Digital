# Build context is the repository root:  docker build -f apps/fargate-api/Dockerfile .
FROM node:24-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY apps/fargate-api/package.json apps/fargate-api/
RUN npm ci --workspace @orbit/core --workspace @orbit/fargate-api --include-workspace-root
COPY packages/core packages/core
COPY apps/fargate-api apps/fargate-api
RUN npm run build --workspace @orbit/fargate-api

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /repo/apps/fargate-api/dist ./dist
COPY --from=build /repo/packages/core/migrations ./migrations
ENV MIGRATIONS_DIR=/app/migrations
# Run as the unprivileged "node" user that ships with the image, never as root.
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/health || exit 1
CMD ["node", "dist/server.mjs"]
