import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;

const ENCRYPTION_VERSION = 'v1';

export type OAuthProvider = 'GITLAB' | 'GITHUB';

const ADDITIONAL_DATA: Record<OAuthProvider, Buffer> = {
  GITLAB: Buffer.from('oss-workbench:gitlab-oauth:v1'),
  GITHUB: Buffer.from('oss-workbench:github-oauth:v1'),
};

function getEncryptionKey(): Buffer {
  const encodedKey = process.env.OAUTH_ENCRYPTION_KEY;

  if (!encodedKey) {
    throw new Error('OAUTH_ENCRYPTION_KEY is not configured.');
  }

  const key = Buffer.from(encodedKey, 'base64');

  if (key.length !== KEY_LENGTH || key.toString('base64') !== encodedKey) {
    throw new Error(
      'OAUTH_ENCRYPTION_KEY must be a valid Base64-encoded 32-byte key.',
    );
  }

  return key;
}

export function encryptOAuthToken(
  token: string,
  provider: OAuthProvider = 'GITLAB',
): string {
  if (!token) {
    throw new Error('Cannot encrypt an empty OAuth token.');
  }

  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);

  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  cipher.setAAD(ADDITIONAL_DATA[provider]);

  const encrypted = Buffer.concat([
    cipher.update(token, 'utf8'),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  // Format: version.iv.authTag.ciphertext
  return [
    ENCRYPTION_VERSION,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function decryptOAuthToken(
  encryptedToken: string,
  provider: OAuthProvider = 'GITLAB',
): string {
  const parts = encryptedToken.split('.');

  if (parts.length !== 4 || parts[0] !== ENCRYPTION_VERSION) {
    throw new Error('Invalid or unsupported encrypted OAuth token.');
  }

  const [, encodedIv, encodedAuthTag, encodedCiphertext] = parts;

  const base64UrlPattern = /^[A-Za-z0-9_-]+$/;

  if (
    !base64UrlPattern.test(encodedIv) ||
    !base64UrlPattern.test(encodedAuthTag) ||
    !base64UrlPattern.test(encodedCiphertext)
  ) {
    throw new Error('Invalid encrypted OAuth token format.');
  }

  const iv = Buffer.from(encodedIv, 'base64url');
  const authTag = Buffer.from(encodedAuthTag, 'base64url');
  const ciphertext = Buffer.from(encodedCiphertext, 'base64url');

  if (
    iv.length !== IV_LENGTH ||
    authTag.length !== AUTH_TAG_LENGTH ||
    ciphertext.length === 0
  ) {
    throw new Error('Invalid encrypted OAuth token data.');
  }

  const key = getEncryptionKey();

  const decipher = createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  decipher.setAAD(ADDITIONAL_DATA[provider]);
  decipher.setAuthTag(authTag);

  try {
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    return decrypted.toString('utf8');
  } catch {
    throw new Error(
      'Unable to decrypt OAuth token. The token or encryption key may be invalid.',
    );
  }
}
