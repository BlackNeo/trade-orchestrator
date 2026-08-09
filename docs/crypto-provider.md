# Crypto provider interface

Cette étape ajoute le contrat commun des providers et un adaptateur de démonstration sans appel réseau. Elle ne place aucun ordre, ne connecte aucun exchange et ne modifie pas le moteur.

## Contrat commun — `src/lib/cryptoProvider.ts`

Chaque adaptateur (OKX, Binance, démo) implémente l’interface `CryptoProviderContract` :

- `id` : identifiant de l’adaptateur (`demo`, plus tard `okx` / `binance`).
- `supportedMarkets` : marchés supportés — `spot` et `swap`.
- `validate(config)` : valide le provider, l’environnement, le marché et les symboles ; retourne `{ ok: true, supportedMarkets }` ou `{ ok: false, issues }`.

Le contrat ne contient aucune fonction de placement d’ordre, aucun appel réseau et aucun secret.

## Flux de validation de préactivation

`validateCryptoConfiguration(env)` dans `src/lib/cryptoConfig.ts` est le point d’entrée read-only pour la préactivation. Il :

1. charge la configuration avec `loadCryptoConfig` ;
2. conserve les valeurs brutes de provider, environnement et marché afin qu’une valeur inconnue ne soit pas masquée par un fallback ;
3. retire les champs de credentials avant validation ;
4. délègue exclusivement à `demoProvider.validate` ;
5. retourne soit `{ ok: true, supportedMarkets }`, soit la liste explicite des erreurs.

Le flux accepte une configuration sûre en `demo` avec un provider configuré (`okx` ou `binance`), un marché `spot` ou `swap`, au moins un symbole valide et le kill-switch actif. Il refuse tout provider, environnement, marché ou symbole invalide, tout environnement `live`, tout `liveEnabled` actif et tout kill-switch désactivé. Aucun client OKX/Binance n’est créé et aucune action réseau n’est déclenchée.

## Statut de validation — `src/lib/cryptoValidationStatus.ts`

`getCryptoValidationStatus(env)` est une projection pure et read-only de `validateCryptoConfiguration(env)` :

- retourne `status: 'ready'` uniquement pour une configuration valide en environnement `demo` ;
- retourne `status: 'blocked'` dès qu’une validation échoue, y compris pour `sandbox`, `live` ou un kill-switch désactivé ;
- expose uniquement les `issues` (`code`, `field`, `message`) du provider, sans configuration ni credential ;
- ne déclenche aucun appel réseau et n’intègre ni UI, ni moteur, ni exchange.

### Erreurs explicites et fail-closed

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
