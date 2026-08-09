import type { CryptoConfig } from './cryptoConfig';
import {
  SUPPORTED_CRYPTO_MARKETS,
  type CryptoProviderContract,
  type ProviderIssue,
  type ProviderValidationResult,
} from './cryptoProvider';

const SYMBOL_PATTERN = /^[A-Z0-9]{2,12}-[A-Z0-9]{2,12}$/;

/**
 * Fail-closed demo adapter. It never touches the network, never places an
 * order and never allows live trading. It exists so integrations can be
 * exercised locally before a real OKX or Binance adapter is introduced.
 */
export const demoProvider: CryptoProviderContract = {
  id: 'demo',
  supportedMarkets: SUPPORTED_CRYPTO_MARKETS,

  validate(config: CryptoConfig): ProviderValidationResult {
    const issues: ProviderIssue[] = [];

    if (config.provider !== 'okx' && config.provider !== 'binance') {
      issues.push({
        code: 'unsupported_provider',
        field: 'provider',
        message: `Unsupported provider "${config.provider}"; expected "okx" or "binance".`,
      });
    }

    if (
      config.environment !== 'demo' &&
      config.environment !== 'sandbox' &&
      config.environment !== 'live'
    ) {
      issues.push({
        code: 'unsupported_environment',
        field: 'environment',
        message: `Unsupported environment "${config.environment}".`,
      });
    }

    if (config.environment === 'live' || config.liveEnabled) {
      issues.push({
        code: 'live_forbidden',
        field: 'environment',
        message: 'Live trading is forbidden in demo mode.',
      });
    }

    if (!SUPPORTED_CRYPTO_MARKETS.includes(config.market)) {
      issues.push({
        code: 'unsupported_market',
        field: 'market',
        message: `Unsupported market "${config.market}"; expected "spot" or "swap".`,
      });
    }

    if (config.symbols.length === 0) {
      issues.push({
        code: 'empty_symbols',
        field: 'symbols',
        message: 'At least one symbol is required.',
      });
    }
    for (const symbol of config.symbols) {
      if (!SYMBOL_PATTERN.test(symbol)) {
        issues.push({
          code: 'invalid_symbol',
          field: 'symbols',
          message: `Invalid symbol "${symbol}"; expected BASE-QUOTE (e.g. BTC-USDT).`,
        });
      }
    }

    if (!config.killSwitch) {
      issues.push({
        code: 'kill_switch_disabled',
        field: 'killSwitch',
        message: 'The kill switch must remain active.',
      });
    }

    if (issues.length > 0) {
      return { ok: false, issues };
    }
    return { ok: true, supportedMarkets: [...SUPPORTED_CRYPTO_MARKETS] };
  },
};
