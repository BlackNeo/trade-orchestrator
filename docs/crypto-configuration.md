# Crypto configuration

Cette fondation est volontairement fail-closed. Elle ne modifie pas le moteur, ne fait aucun appel réseau et ne place aucun ordre.

## Variables

- `CRYPTO_PROVIDER` : `okx` (défaut) ou `binance`.
- `CRYPTO_ENVIRONMENT` : `demo` (défaut), `sandbox` ou `live`.
- `CRYPTO_MARKET` : `spot` (défaut) ou `swap`.
- `CRYPTO_SYMBOLS` : liste séparée par des virgules, par exemple `BTC-USDT,ETH-USDT`.
- `CRYPTO_API_KEY`, `CRYPTO_API_SECRET`, `CRYPTO_API_PASSPHRASE` : secrets runtime uniquement, jamais dans Git.
- `CRYPTO_LIVE_ENABLED` : doit être exactement `true`.
- `CRYPTO_ENGINE_ENABLED` : désactivé par défaut et forcé à `false` lorsque le live est actif.
- `CRYPTO_KILL_SWITCH` : actif par défaut ; seule la valeur exacte `false` le désactive.

## Règles de sécurité

- `liveEnabled` vaut `true` uniquement si l’environnement vaut `live`, si `CRYPTO_LIVE_ENABLED=true` et si la clé et le secret sont présents.
- Les secrets ne doivent jamais être préfixés `VITE_` ni consommés dans le frontend.
- La liste des symboles vient de l’environnement ; elle n’est pas imposée en dur et devra être validée par le provider lors d’une étape ultérieure.
- Cette étape ne fait aucun appel réseau et ne passe aucun ordre réel.

## État initial attendu

`demo` / `okx` / `spot` / moteur inactif / kill-switch actif / live bloqué.
