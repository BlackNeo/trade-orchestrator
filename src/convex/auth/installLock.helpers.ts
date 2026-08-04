/* ============================================================
   STRATOS — V3.3 — Helpers Web Crypto pour le verrou d'install
   Exporte les primitives cryptographiques utilisées par
   installLock.ts afin qu'elles soient testables en pur TS.
   ============================================================ */

export function toHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return toHex(digest);
}

export function randomBase64Url(len: number): string {
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let out = "";
  for (let i = 0; i < arr.length; i++) out += alphabet[arr[i] % alphabet.length];
  return out;
}

export const CODE_LEN = 12;
