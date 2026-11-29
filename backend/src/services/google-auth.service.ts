import { timingSafeEqual } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';

const googleClient = new OAuth2Client();

function nonceMatches(
  tokenNonce: string | undefined,
  expectedNonce: string,
): boolean {
  if (!tokenNonce) {
    return false;
  }

  const tokenBuffer = Buffer.from(tokenNonce);
  const expectedBuffer = Buffer.from(expectedNonce);

  return (
    tokenBuffer.length === expectedBuffer.length &&
    timingSafeEqual(tokenBuffer, expectedBuffer)
  );
}

export async function verifyGoogleIdToken(
  idToken: string,
  expectedNonce: string,
) {
  const clientId = process.env.GOOGLE_CLIENT_ID;

  if (!clientId) {
    throw new Error('GOOGLE_CLIENT_ID is not configured');
  }

  const ticket = await googleClient.verifyIdToken({
    idToken,
    audience: clientId,
  });

  const payload = ticket.getPayload();

  if (
    !payload ||
    !payload.sub ||
    !payload.email ||
    payload.email_verified !== true ||
    !nonceMatches(payload.nonce, expectedNonce)
  ) {
    throw new Error('Google ID token verification failed');
  }

  return {
    googleId: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: payload.name?.trim() || payload.email.split('@')[0],
  };
}
