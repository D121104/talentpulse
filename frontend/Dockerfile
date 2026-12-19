# syntax=docker/dockerfile:1
FROM node:22.14.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV VITE_API_URL=/api/v1 VITE_SOCKET_URL=/ VITE_WS_URL=/
RUN npm run build

FROM caddy:2.11.9-alpine
RUN apk upgrade --no-cache
COPY --from=build /app/dist /srv
COPY --from=deployment Caddyfile /etc/caddy/Caddyfile
COPY --from=deployment compose.yml deploy.sh /opt/talentpulse/
