import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const algorithm = "aes-256-gcm";
const nonceBytes = 12;

export function parseWingsEncryptionKey(value: string | undefined): Buffer | null {
  if (!value) {
    return null;
  }

  const key = Buffer.from(value, "base64");
  if (key.length !== 32 || key.toString("base64") !== value) {
    throw new Error("WINGS_CREDENTIAL_ENCRYPTION_KEY must be a canonical base64-encoded 32-byte key");
  }
  return key;
}

export function encryptCredential(token: string, key: Buffer): string {
  const nonce = randomBytes(nonceBytes);
  const cipher = createCipheriv(algorithm, key, nonce);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${nonce.toString("base64")}.${tag.toString("base64")}.${ciphertext.toString("base64")}`;
}

export function decryptCredential(payload: string, key: Buffer): string {
  const [version, nonceEncoded, tagEncoded, ciphertextEncoded, extra] = payload.split(".");
  if (version !== "v1" || !nonceEncoded || !tagEncoded || !ciphertextEncoded || extra !== undefined) {
    throw new Error("Stored encrypted credential has an unsupported format");
  }

  const nonce = Buffer.from(nonceEncoded, "base64");
  const tag = Buffer.from(tagEncoded, "base64");
  const ciphertext = Buffer.from(ciphertextEncoded, "base64");
  if (nonce.length !== nonceBytes || tag.length !== 16) {
    throw new Error("Stored encrypted credential is malformed");
  }

  const decipher = createDecipheriv(algorithm, key, nonce);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export const encryptWingsToken = encryptCredential;
export const decryptWingsToken = decryptCredential;
