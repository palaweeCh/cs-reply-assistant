# Static web + reverse proxy (Caddy, automatic HTTPS). Build context: repository root.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY shared/ shared/
COPY web/package.json web/package-lock.json web/
RUN npm --prefix web ci
COPY web/ web/
RUN npm --prefix web run build

FROM caddy:2.8.4-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/web/dist /srv
