import { describe, expect, it } from 'vitest';
import { getCryptoValidationStatus } from '../lib/cryptoValidationStatus';

describe('crypto validation status', () => {
  it('returns ready only for a valid demo configuration', () => {
    expect(
      getCryptoValidationStatus({
        CRYPTO_PROVIDER: 'okx',
        CRYPTO_ENVIRONMENT: 'demo',
        CRYPTO_MARKET: 'spot',
        CRYPTO_SYMBOLS: 'BTC-USDT',
      }),
    ).toEqual({ status: 'ready', issues: [] });
  });

  it('blocks a valid sandbox configuration because ready is demo-only', () => {
    const result = getCryptoValidationStatus({
      CRYPTO_ENVIRONMENT: 'sandbox',
      CRYPTO_SYMBOLS: 'BTC-USDT',
    });

    expect(result.status).toBe('blocked');
    expect(result.issues.map((issue) => issue.code)).toContain(
      'unsupported_environment',
    );
  });

  it('blocks unknown providers', () => {
    const result = getCryptoValidationStatus({
      CRYPTO_PROVIDER: 'kraken',
      CRYPTO_SYMBOLS: 'BTC-USDT',
    });

    expect(result.status).toBe('blocked');
    expect(result.issues.map((issue) => issue.code)).toContain(
      'unsupported_provider',
    );
  });

  it('blocks unknown markets', () => {
    const result = getCryptoValidationStatus({
      CRYPTO_MARKET: 'margin',
      CRYPTO_SYMBOLS: 'BTC-USDT',
    });

    expect(result.status).toBe('blocked');
    expect(result.issues.map((issue) => issue.code)).toContain(
      'unsupported_market',
    );
  });

  it('blocks missing and malformed symbols', () => {
    expect(getCryptoValidationStatus({}).status).toBe('blocked');
    expect(
      getCryptoValidationStatus({ CRYPTO_SYMBOLS: 'BTCUSDT' }).issues.map(
        (issue) => issue.code,
      ),
    ).toContain('invalid_symbol');
  });

  it('blocks live environments and disabled kill-switches', () => {
    const live = getCryptoValidationStatus({
      CRYPTO_ENVIRONMENT: 'live',
      CRYPTO_SYMBOLS: 'BTC-USDT',
    });
    const killSwitch = getCryptoValidationStatus({
      CRYPTO_KILL_SWITCH: 'false',
      CRYPTO_SYMBOLS: 'BTC-USDT',
    });

    expect(live.status).toBe('blocked');
    expect(live.issues.map((issue) => issue.code)).toContain('live_forbidden');
    expect(killSwitch.status).toBe('blocked');
    expect(killSwitch.issues.map((issue) => issue.code)).toContain(
      'kill_switch_disabled',
    );
  });

  it('returns issues without credentials or other secret fields', () => {
    const result = getCryptoValidationStatus({
      CRYPTO_SYMBOLS: '',
      CRYPTO_API_KEY: 'input-key-is-not-returned',
      CRYPTO_API_SECRET: 'input-secret-is-not-returned',
      CRYPTO_API_PASSPHRASE: 'input-passphrase-is-not-returned',
    });

    expect(result.status).toBe('blocked');
    expect(JSON.stringify(result)).not.toContain('input-key-is-not-returned');
    expect(JSON.stringify(result)).not.toContain('input-secret-is-not-returned');
    expect(JSON.stringify(result)).not.toContain(
      'input-passphrase-is-not-returned',
    );
    for (const issue of result.issues) {
      expect(issue).not.toHaveProperty('apiKey');
      expect(issue).not.toHaveProperty('apiSecret');
      expect(issue).not.toHaveProperty('apiPassphrase');
    }
  });
});
