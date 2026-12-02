// Only used by the one-time legacy sign-in that migrates a pre-Cringle draw.

/** Constant-time password check (compares HMACs made with a throwaway key). */
export async function checkPassword(input: string): Promise<boolean> {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const a = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(input)));
  const b = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(expected)));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
