import { describe, expect, it } from 'vitest';
import {
  isCryptoConfigurationSafe,
  loadCryptoConfig,
  validateCryptoConfiguration,
} from '../lib/cryptoConfig';

describe('crypto configuration', () => {
  it('uses fail-closed defaults', () => {
    const config = loadCryptoConfig({});
    expect(config).toMatchObject({ provider: 'okx', environment: 'demo', market: 'spot', liveEnabled: false, engineEnabled: false, killSwitch: true });
  });
  it('parses and normalizes symbols', () => {
    expect(loadCryptoConfig({ CRYPTO_SYMBOLS: ' btc-usdt, ETH-USDT, ' }).symbols).toEqual(['BTC-USDT', 'ETH-USDT']);
  });
  it('falls back for unknown provider, environment and market', () => {
    expect(loadCryptoConfig({ CRYPTO_PROVIDER: 'kraken', CRYPTO_ENVIRONMENT: 'test', CRYPTO_MARKET: 'margin' })).toMatchObject({ provider: 'okx', environment: 'demo', market: 'spot' });
  });
  it('blocks live without all required conditions', () => {
    expect(loadCryptoConfig({ CRYPTO_ENVIRONMENT: 'live', CRYPTO_LIVE_ENABLED: 'true', CRYPTO_API_KEY: 'key' }).liveEnabled).toBe(false);
  });
  it('ignores non-true live values', () => {
    expect(loadCryptoConfig({ CRYPTO_ENVIRONMENT: 'live', CRYPTO_LIVE_ENABLED: 'TRUE', CRYPTO_API_KEY: 'key', CRYPTO_API_SECRET: 'secret' }).liveEnabled).toBe(false);
  });
  it('disables the engine when live is active', () => {
    expect(loadCryptoConfig({ CRYPTO_ENVIRONMENT: 'live', CRYPTO_LIVE_ENABLED: 'true', CRYPTO_API_KEY: 'key', CRYPTO_API_SECRET: 'secret', CRYPTO_ENGINE_ENABLED: 'true' })).toMatchObject({ liveEnabled: true, engineEnabled: false });
  });
  it('allows only explicit false to disable the kill-switch', () => {
    expect(loadCryptoConfig({ CRYPTO_KILL_SWITCH: 'false' }).killSwitch).toBe(false);
    expect(loadCryptoConfig({ CRYPTO_KILL_SWITCH: '0' }).killSwitch).toBe(true);
  });
  it('guards the safe initial configuration', () => {
    expect(isCryptoConfigurationSafe(loadCryptoConfig({}))).toBe(true);
    expect(isCryptoConfigurationSafe(loadCryptoConfig({ CRYPTO_ENVIRONMENT: 'live' }))).toBe(false);
  });
});

describe('crypto pre-activation validation', () => {
  const issueCodes = (env: Record<string, string | undefined>) => {
    const result = validateCryptoConfiguration(env);
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error('Expected fail-closed validation result');
    }
    return result.issues.map((issue) => issue.code);
  };

  it('accepts a valid demo configuration through DemoProvider', () => {
    const result = validateCryptoConfiguration({
      CRYPTO_PROVIDER: 'okx',
      CRYPTO_ENVIRONMENT: 'demo',
      CRYPTO_MARKET: 'spot',
      CRYPTO_SYMBOLS: 'BTC-USDT',
    });

    expect(result).toEqual({
      ok: true,
      supportedMarkets: ['spot', 'swap'],
    });
    expect(loadCryptoConfig({})).toMatchObject({
      liveEnabled: false,
      engineEnabled: false,
      killSwitch: true,
    });
  });

  it('rejects an unknown provider', () => {
    expect(issueCodes({ CRYPTO_PROVIDER: 'kraken' })).toContain(
      'unsupported_provider',
    );
  });

  it('rejects an unknown environment', () => {
    expect(issueCodes({ CRYPTO_ENVIRONMENT: 'production' })).toContain(
      'unsupported_environment',
    );
  });

  it('rejects an unknown market', () => {
    expect(issueCodes({ CRYPTO_MARKET: 'margin' })).toContain(
      'unsupported_market',
    );
  });

  it('rejects an empty symbol list', () => {
    expect(issueCodes({ CRYPTO_SYMBOLS: '' })).toContain('empty_symbols');
  });

  it('rejects malformed symbols', () => {
    expect(issueCodes({ CRYPTO_SYMBOLS: 'BTCUSDT' })).toContain(
      'invalid_symbol',
    );
  });

  it('rejects live environments before activation', () => {
    expect(issueCodes({ CRYPTO_ENVIRONMENT: 'live' })).toContain(
      'live_forbidden',
    );
  });

  it('rejects a disabled kill-switch', () => {
    expect(issueCodes({ CRYPTO_KILL_SWITCH: 'false' })).toContain(
      'kill_switch_disabled',
    );
  });
});
