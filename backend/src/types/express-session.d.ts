import 'express-session';

declare module 'express-session' {
  interface SessionData {
    userId: string;

    gitlabOAuthState?: string;
    gitlabOAuthCodeVerifier?: string;
    gitlabOAuthStartedAt?: number;
    googleAuthNonce?: string;
    googleLinkNonce?: string;
  }
}
