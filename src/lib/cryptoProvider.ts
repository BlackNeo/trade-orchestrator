import type { CryptoConfig, CryptoMarket } from './cryptoConfig';

export const SUPPORTED_CRYPTO_MARKETS: readonly CryptoMarket[] = ['spot', 'swap'];

export type ProviderIssueCode =
  | 'unsupported_provider'
  | 'unsupported_environment'
  | 'unsupported_market'
  | 'invalid_symbol'
  | 'empty_symbols'
  | 'live_forbidden'
  | 'kill_switch_disabled';

export interface ProviderIssue {
  code: ProviderIssueCode;
  field: string;
  message: string;
}

export type ProviderValidationResult =
  | { ok: true; supportedMarkets: CryptoMarket[] }
  | { ok: false; issues: ProviderIssue[] };

/**
 * Common contract every crypto provider adapter (OKX, Binance, demo) must
 * implement. It deliberately contains no order placement function, no network
 * call and no secret: it only validates a configuration in a fail-closed way
 * and reports every problem explicitly.
 */
export interface CryptoProviderContract {
  readonly id: string;
  readonly supportedMarkets: readonly CryptoMarket[];
  validate(config: CryptoConfig): ProviderValidationResult;
}
