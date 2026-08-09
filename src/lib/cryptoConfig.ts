import { demoProvider } from './demoProvider';
import type { ProviderValidationResult } from './cryptoProvider';

export type CryptoProvider = 'okx' | 'binance';
export type CryptoEnvironment = 'demo' | 'sandbox' | 'live';
export type CryptoMarket = 'spot' | 'swap';

export interface CryptoConfig {
  provider: CryptoProvider;
  environment: CryptoEnvironment;
  market: CryptoMarket;
  symbols: string[];
  apiKey?: string;
  apiSecret?: string;
  apiPassphrase?: string;
  liveEnabled: boolean;
  engineEnabled: boolean;
  killSwitch: boolean;
}

const parseList = (value: string | undefined): string[] =>
  (value ?? '').split(',').map((item) => item.trim().toUpperCase()).filter(Boolean);

const asProvider = (value: string | undefined): CryptoProvider =>
  value === 'binance' ? 'binance' : 'okx';

const asEnvironment = (value: string | undefined): CryptoEnvironment =>
  value === 'sandbox' || value === 'live' ? value : 'demo';

const asMarket = (value: string | undefined): CryptoMarket =>
  value === 'swap' ? 'swap' : 'spot';

const asBoolean = (value: string | undefined): boolean => value === 'true';

export const loadCryptoConfig = (
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {},
): CryptoConfig => {
  const environment = asEnvironment(env.CRYPTO_ENVIRONMENT);
  const requestedLive = asBoolean(env.CRYPTO_LIVE_ENABLED);
  const credentialsPresent = Boolean(env.CRYPTO_API_KEY && env.CRYPTO_API_SECRET);
  const liveEnabled = environment === 'live' && requestedLive && credentialsPresent;

  return {
    provider: asProvider(env.CRYPTO_PROVIDER),
    environment,
    market: asMarket(env.CRYPTO_MARKET),
    symbols: parseList(env.CRYPTO_SYMBOLS),
    apiKey: env.CRYPTO_API_KEY,
    apiSecret: env.CRYPTO_API_SECRET,
    apiPassphrase: env.CRYPTO_API_PASSPHRASE,
    liveEnabled,
    engineEnabled: asBoolean(env.CRYPTO_ENGINE_ENABLED) && !liveEnabled,
    killSwitch: env.CRYPTO_KILL_SWITCH !== 'false',
  };
};

export const isCryptoConfigurationSafe = (config: CryptoConfig): boolean =>
  config.killSwitch && !config.liveEnabled && config.environment !== 'live';

/**
 * Read-only pre-activation validation through the demo provider only.
 * Raw selector values are preserved for validation so unknown values cannot
 * be hidden by the fail-closed defaults used by loadCryptoConfig.
 */
export const validateCryptoConfiguration = (
  env: Record<string, string | undefined> =
    typeof process !== 'undefined' ? process.env : {},
): ProviderValidationResult => {
  const config = loadCryptoConfig(env);
  const configForValidation: CryptoConfig = {
    ...config,
    provider: (env.CRYPTO_PROVIDER ?? config.provider) as CryptoProvider,
    environment: (env.CRYPTO_ENVIRONMENT ?? config.environment) as CryptoEnvironment,
    market: (env.CRYPTO_MARKET ?? config.market) as CryptoMarket,
    apiKey: undefined,
    apiSecret: undefined,
    apiPassphrase: undefined,
  };

  return demoProvider.validate(configForValidation);
};
