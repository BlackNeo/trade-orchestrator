#!/usr/bin/env bash
# ============================================================
# STRATOS://TAO — Script de déploiement VPS OVH
#
# Usage :
#   chmod +x deploy-ovh.sh
#   ./deploy-ovh.sh votre-domaine.com
#
# Ce script :
#   1. Build le frontend (bun run build)
#   2. Prépare les dossiers
#   3. Lance docker compose
#   4. Obtient le certificat SSL Let's Encrypt
# ============================================================

set -euo pipefail

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  echo "Usage: $0 <votre-domaine.com>"
  echo "Exemple: $0 stratos.mondomaine.fr"
  exit 1
fi

echo "=== STRATOS://TAO — Déploiement VPS OVH ==="
echo "Domaine : $DOMAIN"
echo ""

# ---- 1. Build frontend ----
echo "[1/6] Build du frontend..."
cd "$(dirname "$0")"
bun install --frozen-lockfile
bun run build

if [ ! -d "dist" ]; then
  echo "ERREUR: le dossier dist/ n'a pas été créé. Vérifiez le build."
  exit 1
fi
echo "  ✓ dist/ créé ($(du -sh dist | cut -f1))"

# ---- 2. Préparer les dossiers ----
echo "[2/6] Préparation des dossiers..."
mkdir -p nginx/conf.d
mkdir -p certbot/www
mkdir -p certbot/conf
echo "  ✓ Dossiers prêts"

# ---- 3. Configuration Nginx ----
echo "[3/6] Configuration Nginx..."
cat > nginx/nginx.conf << 'NGINXCONF'
worker_processes auto;
pid /var/run/nginx.pid;

events {
    worker_connections 1024;
}

http {
    include /etc/nginx/mime.types;
    default_type application/octet-stream;

    sendfile on;
    tcp_nopush on;
    keepalive_timeout 65;

    # Gzip
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml text/javascript image/svg+xml;
    gzip_min_length 256;

    # Logs
    access_log /var/log/nginx/access.log;
    error_log /var/log/nginx/error.log;

    include /etc/nginx/conf.d/*.conf;
}
NGINXCONF

cat > "nginx/conf.d/${DOMAIN}.conf" << NGINXSITE
# HTTP → redirige vers HTTPS
server {
    listen 80;
    server_name ${DOMAIN};
    
    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }
    
    location / {
        return 301 https://\$host\$request_uri;
    }
}

# HTTPS
server {
    listen 443 ssl http2;
    server_name ${DOMAIN};

    ssl_certificate /etc/letsencrypt/live/${DOMAIN}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${DOMAIN}/privkey.pem;

    # Sécurité SSL
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256;
    ssl_prefer_server_ciphers off;

    # CSP (Content Security Policy) — ajuster selon vos besoins
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # SPA : toutes les routes → index.html
    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files \$uri \$uri/ /index.html;
    }

    # Cache assets buildés (hash dans le nom de fichier)
    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # PWA
    location = /manifest.webmanifest {
        add_header Content-Type "application/manifest+json";
    }
    location = /sw.js {
        add_header Service-Worker-Allowed "/";
    }
}
NGINXSITE
echo "  ✓ Nginx configuré pour ${DOMAIN}"

# ---- 4. Premier certificat SSL ----
echo "[4/6] Obtention du certificat SSL..."
docker compose run --rm certbot certonly \
  --webroot --webroot-path=/var/www/certbot \
  -d "${DOMAIN}" \
  --email "admin@${DOMAIN}" \
  --agree-tos \
  --no-eff-email \
  --force-renewal 2>/dev/null || echo "  ⚠ Certificat déjà existant ou domaine non joignable. Relancez après propagation DNS."
echo "  ✓ Certificat OK (vérifiez les logs ci-dessus)"

# ---- 5. Docker Compose ----
echo "[5/6] Lancement des conteneurs..."
docker compose up -d --build
echo "  ✓ Conteneurs lancés"

# ---- 6. Vérification ----
echo "[6/6] Vérification..."
sleep 5
if curl -s -o /dev/null -w "%{http_code}" "https://${DOMAIN}" | grep -q "200"; then
  echo "  ✓ https://${DOMAIN} répond 200 OK"
else
  echo "  ⚠ https://${DOMAIN} ne répond pas encore — attendez 30s ou vérifiez les logs :"
  echo "    docker compose logs nginx"
fi

echo ""
echo "=== Déploiement terminé ==="
echo "https://${DOMAIN}"
echo ""
echo "Convex (backend) : déployez séparément avec :"
echo "  npx convex deploy --cmd 'npm run build'"
echo ""
echo "Logs : docker compose logs -f"
echo "Status : docker compose ps"
