import { describe, expect, it } from 'vitest';
import { isCryptoConfigurationSafe, loadCryptoConfig } from '../lib/cryptoConfig';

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
