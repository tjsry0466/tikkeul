# 컨테이너 하나: NestJS API 가 빌드한 PWA(apps/web/dist)를 같이 내보낸다.
FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /app
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY apps apps
RUN pnpm --filter @tikkeul/web build && pnpm --filter @tikkeul/api build \
  && pnpm --filter @tikkeul/api deploy --prod --legacy /out

FROM node:24-alpine
ENV NODE_ENV=production PORT=3000 WEB_DIST=/app/web
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/package.json ./
COPY --from=build /app/apps/api/dist ./dist
COPY --from=build /app/apps/api/drizzle ./drizzle
COPY --from=build /app/apps/web/dist ./web
USER node
EXPOSE 3000
CMD ["node", "dist/main"]
