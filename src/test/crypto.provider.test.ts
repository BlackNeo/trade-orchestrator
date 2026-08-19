import { describe, expect, it } from 'vitest';
import { loadCryptoConfig, type CryptoConfig } from '../lib/cryptoConfig';
import {
  SUPPORTED_CRYPTO_MARKETS,
  type CryptoProviderContract,
} from '../lib/cryptoProvider';
import { demoProvider } from '../lib/demoProvider';

const validConfig: CryptoConfig = loadCryptoConfig({
  CRYPTO_SYMBOLS: 'BTC-USDT',
});

const withConfig = (patch: Partial<CryptoConfig>): CryptoConfig => ({
  ...validConfig,
  ...patch,
});

describe('crypto provider contract', () => {
  it('exposes a common contract for spot and swap markets', () => {
    expect(SUPPORTED_CRYPTO_MARKETS).toEqual(['spot', 'swap']);
    expect(demoProvider.id).toBe('demo');
    expect(demoProvider.supportedMarkets).toEqual(['spot', 'swap']);
    expect(demoProvider.validate).toBeTypeOf('function');
  });

  it('validates without any network, order or secret surface', () => {
    const contractKeys: Array<keyof CryptoProviderContract> = [
      'id',
      'supportedMarkets',
      'validate',
    ];
    for (const key of contractKeys) {
      expect(key in demoProvider).toBe(true);
    }
    expect(demoProvider).not.toHaveProperty('placeOrder');
    expect(demoProvider).not.toHaveProperty('fetchTickers');
    expect(demoProvider).not.toHaveProperty('apiKey');
    expect(demoProvider).not.toHaveProperty('apiSecret');
  });
});

describe('demo provider validation', () => {
  it('accepts a safe demo configuration', () => {
    const result = demoProvider.validate(validConfig);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.supportedMarkets).toEqual(['spot', 'swap']);
    }
  });

  it('accepts both spot and swap markets', () => {
    expect(demoProvider.validate(withConfig({ market: 'spot' })).ok).toBe(true);
    expect(demoProvider.validate(withConfig({ market: 'swap' })).ok).toBe(true);
  });

  it('rejects an unsupported provider', () => {
    const result = demoProvider.validate(
      withConfig({ provider: 'kraken' as CryptoConfig['provider'] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((i) => i.code)).toContain(
        'unsupported_provider',
      );
    }
  });

  it('rejects an unsupported environment', () => {
    const result = demoProvider.validate(
      withConfig({ environment: 'production' as CryptoConfig['environment'] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((i) => i.code)).toContain(
        'unsupported_environment',
      );
    }
  });

  it('always blocks live trading', () => {
    const byEnvironment = demoProvider.validate(
      withConfig({ environment: 'live' }),
    );
    const byFlag = demoProvider.validate(
      withConfig({ environment: 'sandbox', liveEnabled: true }),
    );
    expect(byEnvironment.ok).toBe(false);
    expect(byFlag.ok).toBe(false);
    if (!byEnvironment.ok && !byFlag.ok) {
      expect(byEnvironment.issues.map((i) => i.code)).toContain(
        'live_forbidden',
      );
      expect(byFlag.issues.map((i) => i.code)).toContain('live_forbidden');
    }
  });

  it('rejects an unsupported market', () => {
    const result = demoProvider.validate(
      withConfig({ market: 'margin' as CryptoConfig['market'] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((i) => i.code)).toContain('unsupported_market');
    }
  });

  it('rejects an empty symbol list', () => {
    const result = demoProvider.validate(withConfig({ symbols: [] }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((i) => i.code)).toContain('empty_symbols');
    }
  });

  it('rejects malformed symbols and reports each one', () => {
    const result = demoProvider.validate(
      withConfig({ symbols: ['BTCUSDT', 'btc-usdt', 'BTC-'] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const invalid = result.issues.filter((i) => i.code === 'invalid_symbol');
      expect(invalid.length).toBe(3);
    }
  });

  it('rejects a disabled kill switch', () => {
    const result = demoProvider.validate(withConfig({ killSwitch: false }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((i) => i.code)).toContain(
        'kill_switch_disabled',
      );
    }
  });

  it('returns every issue instead of failing on the first one', () => {
    const result = demoProvider.validate(
      withConfig({
        provider: 'kraken' as CryptoConfig['provider'],
        symbols: [],
        killSwitch: false,
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const codes = result.issues.map((i) => i.code);
      expect(codes).toContain('unsupported_provider');
      expect(codes).toContain('empty_symbols');
      expect(codes).toContain('kill_switch_disabled');
      expect(result.issues.length).toBe(3);
    }
  });

  it('reports explicit messages for every issue', () => {
    const result = demoProvider.validate(
      withConfig({ market: 'margin' as CryptoConfig['market'] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      for (const issue of result.issues) {
        expect(issue.field.length).toBeGreaterThan(0);
        expect(issue.message.length).toBeGreaterThan(0);
      }
    }
  });
});
