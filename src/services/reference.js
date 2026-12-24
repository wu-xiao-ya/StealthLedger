// Keep Android and CSV identities comparable without storing new plaintext order numbers.
export async function reference(value) {
  if (!value || /:sha256:[a-f0-9]{64}$/.test(value)) return value;
  const platform = value.split(":")[0];
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return platform + ":sha256:" + Array.from(new Uint8Array(digest),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
}
