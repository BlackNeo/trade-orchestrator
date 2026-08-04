# STRATOS://TAO — Déploiement VPS OVH

## Prérequis

- **VPS OVH** : Ubuntu 22.04+, min 2 vCPU / 4 Go RAM / 40 Go SSD
- **Nom de domaine** configuré (DNS type A → IP du VPS)
- **Convex** compte pour le backend (déploiement séparé)

## Installation rapide (5 minutes)

### 1. Installer Docker sur le VPS

```bash
ssh root@<IP_VPS>
curl -fsSL https://get.docker.com | sh
apt install -y docker-compose-plugin git
```

### 2. Cloner le projet

```bash
git clone <votre-repo> /opt/stratos
cd /opt/stratos
```

### 3. Configurer l'environnement Convex

Copier vos variables d'environnement Convex (depuis le dashboard Convex > Settings > Environment Variables) :

```bash
# Pas de .env à créer — Convex se gère via le dashboard
npx convex deploy --cmd 'npm run build'
```

### 4. Déployer le frontend

```bash
chmod +x deploy-ovh.sh
./deploy-ovh.sh votre-domaine.com
```

Le script :
- Build le frontend (Vite + React + Tailwind)
- Configure Nginx (reverse proxy + SSL)
- Obtient un certificat Let's Encrypt
- Lance les conteneurs Docker

### 5. Vérifier

```bash
# Status
docker compose ps

# Logs
docker compose logs -f

# Test
curl -I https://votre-domaine.com
```

## Architecture Docker

```
                  ┌─────────────┐
                  │   Internet  │
                  └──────┬──────┘
                         │ :443 (HTTPS)
                  ┌──────▼──────┐
                  │   Nginx     │  reverse proxy + SSL
                  │   :80/:443  │  static files (SPA)
                  └──────┬──────┘
                         │
                  ┌──────▼──────┐
                  │   App       │  serve -s dist/
                  │   :3000     │  (fallback, optionnel)
                  └─────────────┘

Backend : Convex (cloud, pas dans Docker)
  - API temps réel
  - Base de données
  - Auth
  - Crons (maintenance, expiry)
```

## Convex (backend) — déploiement séparé

Le backend Convex est une plateforme cloud managée. Vous ne le déployez PAS sur le VPS.

```bash
# Depuis votre machine de dev (ou le VPS si vous y avez accès)
cd /opt/stratos
npx convex deploy --cmd 'npm run build'
```

Cela déploie :
- Toutes les fonctions Convex (mutations, queries, actions)
- Les crons (expiry, maintenance, GC)
- Les schémas de base de données
- L'authentification

## Maintenance

### Renouvellement SSL (automatique)

Le conteneur `certbot` renouvelle automatiquement les certificats tous les jours.
Vérification manuelle :

```bash
docker compose exec certbot certbot renew --dry-run
```

### Mise à jour de l'application

```bash
cd /opt/stratos
git pull
./deploy-ovh.sh votre-domaine.com
```

### Logs et monitoring

```bash
# Logs Nginx
docker compose logs nginx -f --tail=100

# Logs App
docker compose logs app -f --tail=100

# Accès au conteneur
docker compose exec nginx sh
```

### Sauvegarde

Convex gère les sauvegardes automatiquement. Pour une sauvegarde manuelle :

```bash
npx convex export --path ./backup-$(date +%Y%m%d)/
```

## Sécurité

- **SSL** : Let's Encrypt, renouvellement automatique
- **Headers** : X-Content-Type-Options, X-Frame-Options, Referrer-Policy
- **Firewall** : ne pas oublier de configurer le firewall OVH

```bash
# Firewall OVH (optionnel mais recommandé)
ufw allow 22    # SSH
ufw allow 80    # HTTP
ufw allow 443   # HTTPS
ufw enable
```

## Scaling

Pour un VPS plus puissant (trafic élevé) :
- Augmenter le VPS OVH (Scale UP)
- Ajouter un CDN (Cloudflare) devant le VPS
- Le backend Convex scale automatiquement

## Support

En cas de problème :
1. `docker compose ps` — vérifier que tous les conteneurs sont UP
2. `docker compose logs nginx` — vérifier les erreurs Nginx
3. `curl -I http://localhost` — tester en local
4. Vérifier la propagation DNS : `dig votre-domaine.com`

## Bootstrap du verrou d'installation (V3.3-FINAL)

Depuis la V3, le compte administrateur (« GOD ») est **verrouillé par défaut** sur
une installation fraîche : la promotion du rôle GOD est refusée tant que le verrou
n'est pas levé. C'est un garde-fou anti-intrusion : même un attaquant qui prendrait
le contrôle de la base ne peut pas se promouvoir admin sans la procédure de
validation par email.

### Procédure de première mise en service

```bash
# 1. Après déploiement, ouvrir la page publique de levée du verrou :
curl -I https://votre-domaine.com/install-lift

# 2. Sur cette page :
#    - Saisir l'email de secours (par défaut la valeur de STRATOS_RECOVERY_EMAIL)
#    - Cliquer « Demander le code » → un code OTP à usage unique (TTL 30 min) est émis
#    - Saisir le code → le verrou est levé → redirection vers /auth

# 3. Se connecter avec le compte GOD, puis terminer la configuration
```

### Variables d'environnement recommandées

```bash
STRATOS_RECOVERY_EMAIL=general.zsd@gmail.com   # email de secours pour le code de levée
STRATOS_ADMIN_USERNAME=stratos-root            # username GOD (jamais « admin »)
STRATOS_SECRETS_KEY=<openssl rand -hex 32>     # clé AES-256-GCM (chiffrement secrets au repos)
```

### Sécurité réseau (toggle serveur de dev)

Si un serveur de dev est exposé, bloquer l'accès direct et ne laisser passer que
le reverse-proxy HTTPS :

```bash
ufw deny 5173/tcp   # bloque l'accès direct au serveur de dev
ufw allow 80,443/tcp
ufw enable
```

### Rappel V3.3-FINAL

- **IRC ML Learner** : 3 états (Stop / Auto / Manuel), OKX par défaut, auto-tune Co-pilot ≥ 55 %
- **Panneau admin IRC** : `dashboard/irc-admin` (toggle ON/OFF, paramètres, dernières exécutions, décisions ML)
- **Panneau Sécurité GOD** : dans `dashboard/admin` (état du verrou, demande de code, levée)
- **Doc technique publique** : `/tech` accessible depuis la landing (sans dévoiler la méthode)
- **Audit** : 9.9/10 · 465 tests · rapport public `/audit-stratos-v3.html`
