# syntax=docker/dockerfile:1.7

# ---------- 1) Build: gera o site estático (páginas públicas pré-renderizadas + SPA) ----------
FROM node:24-alpine AS build
WORKDIR /workspace

# Dependências primeiro: só voltam a ser instaladas quando o package-lock.json muda.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY . .
# Endereço público do site (canonical, sitemap, Open Graph). Tem precedência sobre o valor do .env.http.
ARG VITE_SITE_URL=http://localhost:5173
ENV VITE_SITE_URL=${VITE_SITE_URL}
# Endereço público do Keycloak (o browser vai lá para o login).
ARG VITE_KEYCLOAK_URL=http://localhost:8180
ENV VITE_KEYCLOAK_URL=${VITE_KEYCLOAK_URL}
RUN npx react-router build --mode http

# ---------- 2) Runtime: nginx sem privilégios a servir build/client e a passar /api para a API ----------
FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
COPY deploy/nginx.local.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/build/client /usr/share/nginx/html

EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
