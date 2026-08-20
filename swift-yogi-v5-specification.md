# Swift Yogi v5 — Spécification exhaustive (prototype 5)

Ce document décrit le périmètre fonctionnel et technique complet de Swift Yogi, tel qu’il doit être reconstruit dans le prototype 5, en intégrant Convex, Dokploy et les exigences de sécurité définies après l’échec du prototype 4.

## 1. Vision et objectifs

Swift Yogi est une console de trading automatisé orientée supervision, conçue pour :

- Observer les marchés crypto en temps réel.
- Simuler des stratégies en mode démo et paper trading.
- Valider les performances et la robustesse avant tout passage en live.
- Superviser l’exécution live avec des garde-fous stricts et un kill-switch.

Objectifs clés :

- Retrouver l’intégralité des fonctionnalités de Swift Yogi (prototype 4) dans un socle technique sain.
- Travailler directement en production via GitHub, sans Freebuff.
- Séparer clairement les environnements : développement, staging, production.
- Intégrer Convex et Dokploy dès le premier sprint.
- Garantir la sécurité des secrets, des clés API et des données utilisateurs.
- Bloquer le trading live jusqu’au Go/No-Go du Sprint 15.

## 2. Périmètre fonctionnel

### 2.1 Rôles et permissions (RBAC)

Six rôles sont définis :

- **Admin** : accès complet, gestion des utilisateurs, configuration globale, audit, déploiement.
- **Trader** : création et modification des stratégies, pilotage des modes démo/paper/live, accès aux positions, ordres, portefeuille, risque, backtests, analytics, journal des signaux, logs et notifications.
- **Analyste** : lecture des stratégies, backtests, analytics, journal des signaux, logs, notifications ; pas de modification ni de pilotage live.
- **Auditeur** : lecture seule de toutes les configurations, logs, audits, métriques de sécurité ; pas d’accès aux clés API ni aux fonctions d’exécution.
- **Invité** : accès limité à la landing, à la documentation publique et à un mode démo restreint.
- **Système** : rôle technique pour les tâches automatisées (cron, webhooks, intégrations).

Permissions détaillées à définir dans Convex (tables `users`, `roles`, `permissions`).

### 2.2 Stratégies de trading

Stratégies à reconstruire à l’identique :

- **Swift Custom** : logique métier originale, paramètres, règles d’entrée/sortie, gestion du risque.
- **Swift Custom Améliorée** : version optimisée avec filtres additionnels, confirmations, ajustements de sizing.
- **Momentum** : détection et suivi des mouvements de prix forts, avec indicateurs de force et de volume.
- **Trend Following** : identification et suivi de tendances long terme, avec filtres de bruit et de correction.
- **Breakout** : détection de cassures de niveaux clés, confirmation volume/volatilité, gestion des faux signaux.
- **EMA/ATR** : combinaisons de moyennes mobiles exponentielles et d’indicateurs de volatilité ATR pour entrées, sorties et stops.

Chaque stratégie doit disposer de :

- Paramètres configurables (périodes, seuils, stops, targets, sizing).
- Règles d’entrée, de sortie, de gestion de position.
- Modes d’exécution : démo, paper, live supervisé··e.
- Journalisation complète des signaux, décisions et exécutions.

### 2.3 Modes d’exécution

- **Démo** : exécution simulée sans impact réel, isolée, reproductible, avec données historiques ou temps réel.
- **Paper trading** : simulation avec conditions réalistes de marché, slippage, frais, latence, mais sans ordre réel.
- **Live supervisé··e** : exécution réelle sur exchange, avec validation humaine, garde-fous, limites de risque, kill-switch et audit complet.

Le passage d’un mode à l’autre doit être explicite, tracé et soumis à des critères Go/No-Go.

### 2.4 Modules fonctionnels

Modules à reconstruire :

- **Dashboard** : vue synthétique des performances, positions, signaux, alertes, état des stratégies et du risque.
- **Positions** : liste, détail, historique, P&L, gestion manuelle (clôture, ajustement).
- **Ordres** : création, modification, annulation, historique, statuts, erreurs.
- **Portefeuille** : soldes, allocation, performance, historique des dépôts/retraits (si applicable).
- **Risque** : exposition, levier, drawdown, VaR, limites par stratégie, par actif, par utilisateur.
- **Backtests** : exécution de stratégies sur données historiques, métriques de performance, robustesse, sensibilité.
- **Analytics** : tableaux de bord avancés, indicateurs clés, comparaisons, cohortes, heatmaps.
- **Journal des signaux** : logs structurés des signaux générés, conditions déclenchantes, décisions, exécutions.
- **Logs et notifications** : logs applicatifs, système, sécurité ; notifications email, push, webhook.

## 3. Landing publique et identité

La landing page est un livrable de niveau 1, à reconstruire avant les écrans internes.

### 3.1 Structure et contenu

- **Navigation publique** : logo, liens vers fonctionnalités, documentation, connexion, inscription, mode invité.
- **Hero / proposition de valeur** : présentation claire de TradeYogi–Swift Yogi, console de trading automatisé orientée supervision.
- **Présentation des exchanges** : mise en avant d’OKX et Binance, intégrations, sécurité, avantages.
- **Modes d’exécution** : explication des modes démo, paper et live supervisé··e, avantages, limites, garde-fous.
- **Stratégies** : présentation détaillée des stratégies Swift Custom, Swift Custom Améliorée, Momentum, Trend Following, Breakout, EMA/ATR.
- **Fonctions de pilotage** : dashboard, positions, ordres, portefeuille, risque, backtests, analytics, journal des signaux, logs et notifications.
- **Sécurité et contrôle** : mise en avant du kill-switch, du RBAC, des garde-fous, du mode démo isolé, de la séparation des environnements.
- **CTA** : appels à l’action vers authentification, inscription, mode invité contrôlé.
- **Fonctionnement / étapes** : observation → simulation → validation → supervision.
- **Risques et avertissements financiers** : aucune garantie de gains, crypto volatile, live soumis à confirmation et Go/No-Go.
- **Footer** : mentions légales, confidentialité, cookies, liens techniques/audit, version.

### 3.2 SEO, PWA et métadonnées

- **SEO** : title, meta description, canonical, Open Graph, Twitter card, JSON-LD WebApplication, manifest PWA, metadata adaptées au domaine de production.
- **Domaine** : aucune référence à `freebuff.dev` ; utilisation du domaine Dokploy de production.
- **Thème** : light/dark, Inter et JetBrains Mono, manifest, WebApplication JSON-LD.
- **Accessibilité** : contrastes, navigation clavier, labels, résumés, ARIA.

## 4. Architecture technique

### 4.1 Socle applicatif

- **Frontend** : React + TypeScript, Vite, Tailwind CSS, composants UI cohérents, responsive, accessible.
- **Backend / data** : Convex pour base de données temps réel, fonctions serverless, authentification, synchronisation frontend/backend.
- **Déploiement** : Dokploy, Docker, images reproductibles, variables secrètes, séparation staging/production.
- **CI/CD** : GitHub Actions pour tests, build, déploiement, rollback.

### 4.2 Convex

- **Schéma cible** : tables `users`, `roles`, `permissions`, `strategies`, `executions`, `signals`, `positions`, `orders`, `portfolios`, `risk`, `backtests`, `analytics`, `logs`, `notifications`, `audit`.
- **Authentification** : gestion des utilisateurs, rôles, permissions, sessions, tokens, refresh, révocation.
- **Fonctions backend** : CRUD, validations, règles métier, intégrations exchanges, tâches planifiées, webhooks.
- **Sécurité** : validation des entrées, contrôle des permissions, audit, logs, rate limiting, protection contre les injections, XSS, CSRF.

### 4.3 Dokploy et Docker

- **Dockerfile** : image reproductible, Node 20 Alpine, dépendances figées, lockfile présent, build déterministe.
- **Variables secrètes** : clés API, tokens, secrets, URLs Convex, configurations exchange, jamais dans Git.
- **Environnements** : staging et production séparés, variables et secrets distincts, déploiements indépendants.
- **Healthchecks** : endpoints frontend et backend, tests de connectivité Convex et exchanges, métriques de santé.

## 5. Sécurité et garde-fous

### 5.1 Secrets et clés API

- Aucun secret dans Git, le frontend, les logs, les erreurs.
- Secrets gérés via Dokploy, variables d’environnement, secrets chiffrés.
- Rotation régulière des clés API, révocation en cas d’incident.

### 5.2 Kill-switch et limites de risque

- Kill-switch global : arrêt immédiat de toute exécution live, clôture des positions, annulation des ordres.
- Limites de risque : exposition maximale, drawdown, levier, perte journalière, par stratégie, par actif, par utilisateur.
- Alertes et notifications : seuils d’alerte, escalade, actions automatiques.

### 5.3 RBAC et audit

- Rôles et permissions stricts, validation côté serveur.
- Audit complet : logs des actions, modifications, accès, erreurs, sécurité.
- Traçabilité : qui, quoi, quand, où, pourquoi.

### 5.4 Protection des données

- Chiffrement des données sensibles, en transit et au repos.
- Protection contre les injections, XSS, CSRF, attaques par force brute.
- Rate limiting, protection des endpoints, validation des entrées.

## 6. Sprints et livrables

### 6.1 Ordre des sprints

Les 15 sprints sont définis dans leur ordre original, adaptés au nouveau socle :

- **Sprint 0** : initialisation, socle technique, Convex, Dokploy, sécurité, tests, rollback.
- **Sprint 1** : landing, identité, SEO, PWA, métadonnées, pages publiques.
- **Sprint 2** : authentification, RBAC, rôles, permissions, sessions, tokens.
- **Sprint 3** : dashboard, navigation, layout, thème, accessibilité.
- **Sprint 4** : stratégies, paramètres, règles, journalisation.
- **Sprint 5** : modes démo, paper, live supervisé··e, garde-fous.
- **Sprint 6** : positions, ordres, portefeuille, risque.
- **Sprint 7** : backtests, analytics, métriques, robustesse.
- **Sprint 8** : journal des signaux, logs, notifications.
- **Sprint 9** : intégrations exchanges, API, webhooks, sécurité.
- **Sprint 10** : tâches planifiées, cron, automation, surveillance.
- **Sprint 11** : audit, métriques de sécurité, conformité.
- **Sprint 12** : optimisation performances, caching, résilience.
- **Sprint 13** : tests end-to-end, validation navigateur, critères Go/No-Go.
- **Sprint 14** : préparation production, documentation, runbooks.
- **Sprint 15** : Go/No-Go, déploiement production, surveillance, rollback.

### 6.2 Critères Go/No-Go

- Tests unitaires, intégration, end-to-end verts.
- Validation navigateur, performance, accessibilité.
- Sécurité : secrets, RBAC, audit, kill-switch, limites de risque.
- Documentation : technique, fonctionnelle, runbooks, incident, rollback.
- Déploiement : reproductible, réversible, surveillé.

## 7. Runbooks et procédures

### 7.1 Déploiement

- Procédure de déploiement staging et production.
- Vérifications pré-déploiement : tests, build, secrets, healthchecks.
- Procédure de rollback : retour à une version antérieure, validation, communication.

### 7.2 Incident

- Détection, alerte, escalation, action, résolution, retour d’expérience.
- Kill-switch, limites de risque, notifications, audit.

### 7.3 Maintenance

- Mises à jour dépendances, Node, Convex, Dokploy, Docker.
- Rotation des secrets, audit, tests de régression.

## 8. Règles de travail

- **Production first** : travail directement sur la branche de production, avec protection et validation.
- **Convex et Dokploy dès le premier sprint** : intégration immédiate, pas de décalage.
- **Sécurité by design** : secrets, RBAC, audit, garde-fous, kill-switch.
- **Tests et validation** : tests unitaires, intégration, end-to-end, validation navigateur, performance, accessibilité.
- **Documentation exhaustive** : technique, fonctionnelle, runbooks, incident, rollback.
- **Transparence et traçabilité** : logs, audit, métriques, alertes, notifications.
- **Aucune automatisation IRC, ML, notification ou cron activée par défaut** : activation explicite, validation, surveillance.

## 9. Conclusion

Ce document sert de référence exhaustive pour le prototype 5 de Swift Yogi. Il intègre l’ensemble des fonctionnalités, contraintes techniques, exigences de sécurité et procédures opérationnelles nécessaires à une reconstruction propre, durable et fiable.
