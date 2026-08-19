# ============================================================
# STRATOS://TAO — Dockerfile de production (Dockploy / VPS)
#
# - Stage 1 (builder) : installe les dépendances (bun.lock) et
#   construit dist/ avec le build de production Vite.
# - Stage 2 (runtime) : image légère node:22-alpine avec `serve`
#   PRÉINSTALLÉ à la construction de l'image — jamais installé au
#   démarrage du conteneur (pas de dépendance réseau au runtime).
#
# Le CMD reste au premier plan (serve ne se termine jamais seul) :
# le conteneur ne peut plus « gracefully shut down » par lui-même.
# ============================================================

# ---- Stage 1 : build ----
FROM oven/bun:1-alpine AS builder
WORKDIR /app

# Couche cache : dépendances avant le code source
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .

# VITE_CONVEX_URL est injectée au build (build arg Dokploy/Compose).
# Sans elle, Vite remplace import.meta.env.VITE_CONVEX_URL par undefined
# au build → « No address provided to ConvexReactClient » au runtime.
ARG VITE_CONVEX_URL
ENV VITE_CONVEX_URL=${VITE_CONVEX_URL}

RUN bun run build

# ---- Stage 2 : runtime ----
FROM node:22-alpine
WORKDIR /app

# serve installé UNE FOIS à la construction de l'image.
# curl ajouté pour les healthchecks externes (curl n'existe pas
# dans alpine par défaut ; busybox fournit wget).
RUN apk add --no-cache curl \
    && npm install -g serve@14

# dist construit dans l'image (pas de bind-mount nécessaire)
COPY --from=builder /app/dist ./dist

EXPOSE 3000

# Serveur statique au premier plan, bind explicite 0.0.0.0:3000
CMD ["serve", "-s", "dist", "-l", "tcp://0.0.0.0:3000"]

# Healthcheck avec start_period : laisse le temps au serveur de booter
# avant de déclarer le conteneur unhealthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/ || exit 1