import { env } from "./runtime.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function encryptionKeyBytes(): Uint8Array {
  const encoded = env("GROQ_KEY_ENCRYPTION_KEY");
  let raw: string;
  try {
    raw = atob(encoded);
  } catch {
    throw new Error("invalid encryption configuration");
  }
  const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  if (bytes.length !== 32) throw new Error("invalid encryption configuration");
  return bytes;
}

async function importedKey(): Promise<CryptoKey> {
  return await crypto.subtle.importKey("raw", encryptionKeyBytes().buffer as ArrayBuffer, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export function bytesToBytea(bytes: Uint8Array): string {
  return `\\x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export function byteaToBytes(value: string): Uint8Array {
  const hex = value.startsWith("\\x") ? value.slice(2) : "";
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) throw new Error("invalid encrypted data");
  return Uint8Array.from({ length: hex.length / 2 }, (_, index) => Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16));
}

export async function encryptSecret(plaintext: string): Promise<{ ciphertext: string; nonce: string }> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce.buffer as ArrayBuffer }, await importedKey(), encoder.encode(plaintext).buffer as ArrayBuffer);
  return { ciphertext: bytesToBytea(new Uint8Array(encrypted)), nonce: bytesToBytea(nonce) };
}

export async function decryptSecret(ciphertext: string, nonce: string): Promise<string> {
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: byteaToBytes(nonce).buffer as ArrayBuffer },
    await importedKey(),
    byteaToBytes(ciphertext).buffer as ArrayBuffer,
  );
  return decoder.decode(plaintext);
}
