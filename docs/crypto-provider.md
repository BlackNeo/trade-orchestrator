# Crypto provider interface

Cette étape ajoute le contrat commun des providers et un adaptateur de démonstration sans appel réseau. Elle ne place aucun ordre, ne connecte aucun exchange et ne modifie pas le moteur.

## Contrat commun — `src/lib/cryptoProvider.ts`

Chaque adaptateur (OKX, Binance, démo) implémente l’interface `CryptoProviderContract` :

- `id` : identifiant de l’adaptateur (`demo`, plus tard `okx` / `binance`).
- `supportedMarkets` : marchés supportés — `spot` et `swap`.
- `validate(config)` : valide le provider, l’environnement, le marché et les symboles ; retourne `{ ok: true, supportedMarkets }` ou `{ ok: false, issues }`.

Le contrat ne contient aucune fonction de placement d’ordre, aucun appel réseau et aucun secret.

## Erreurs explicites et fail-closed

Toute configuration invalide retourne la liste complète des `issues` (`code`, `field`, `message`) :

- `unsupported_provider` — provider ni `okx` ni `binance`.
- `unsupported_environment` — environnement inconnu.
- `unsupported_market` — marché ni `spot` ni `swap`.
- `empty_symbols` — aucune paire configurée.
- `invalid_symbol` — symbole mal formé (attendu `BASE-QUOTE`, ex. `BTC-USDT`).
- `live_forbidden` — environnement `live` ou flag live actif.
- `kill_switch_disabled` — kill-switch désactivé.

## DemoProvider — `src/lib/demoProvider.ts`

Adaptateur de démonstration, sans réseau :

- `id: 'demo'`, marchés `spot` et `swap`.
- Live toujours bloqué (`live_forbidden`), kill-switch requis.
- Validation stricte des symboles au format `BASE-QUOTE`.

## Critères de validation

- zéro appel réseau ;
- zéro secret ;
- zéro ordre réel ;
- live toujours bloqué ;
- moteur inchangé ;
- aucun ticker modifié.
