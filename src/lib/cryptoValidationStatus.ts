import { validateCryptoConfiguration } from './cryptoConfig';
import type { ProviderIssue } from './cryptoProvider';

export type CryptoValidationStatus = 'ready' | 'blocked';

export interface CryptoValidationStatusResult {
  status: CryptoValidationStatus;
  issues: ProviderIssue[];
}

const DEMO_ENVIRONMENT_ISSUE: ProviderIssue = {
  code: 'unsupported_environment',
  field: 'environment',
  message: 'Ready status requires the demo environment.',
};

/**
 * Pure read-only status projection for the pre-activation provider check.
 * Ready is reserved for a valid demo configuration; every issue is blocked.
 */
export const getCryptoValidationStatus = (
  env: Record<string, string | undefined> =
    typeof process !== 'undefined' ? process.env : {},
): CryptoValidationStatusResult => {
  const validation = validateCryptoConfiguration(env);

  if (!validation.ok) {
    return {
      status: 'blocked',
      issues: validation.issues.map((issue) => ({ ...issue })),
    };
  }

  if ((env.CRYPTO_ENVIRONMENT ?? 'demo') !== 'demo') {
    return {
      status: 'blocked',
      issues: [{ ...DEMO_ENVIRONMENT_ISSUE }],
    };
  }

  return { status: 'ready', issues: [] };
};
