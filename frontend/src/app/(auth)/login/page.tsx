'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiGet, apiPost, ApiError, ApiConnectionError } from '@/lib/api';
import { trackEvent } from '@/lib/analytics/client';
import {
  renderGoogleIdentityButton,
  type GoogleCredentialResponse,
} from '@/lib/google-identity';

type LoginResponse = {
  message: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
};

function PasswordVisibilityIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      className="h-5 w-5"
    >
      <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8" strokeLinecap="round" />
      <path
        d="M9.9 5.2A10.8 10.8 0 0112 5c5.2 0 8.7 4.5 9.5 6.5a10.8 10.8 0 01-3.1 4.2M6.2 6.2A13 13 0 002.5 11.5c.8 2 4.3 6.5 9.5 6.5 1 0 2-.2 2.9-.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      className="h-5 w-5"
    >
      <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.5" />
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [googleReady, setGoogleReady] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(true);
  const googleButtonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const googleResult = params.get('googleResult');

    let message = '';

    if (googleResult === 'account-exists') {
      message =
        'An account with this email already exists. Please sign in using your existing method, then connect Google from Settings.';
    } else if (googleResult === 'rate-limited') {
      message = 'Too many attempts. Please wait and try again.';
    } else if (googleResult === 'failed') {
      message = 'Google authentication failed. Please try again.';
    }

    if (message) {
      // This effect intentionally transfers a URL result into UI state.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(message);
    }

    if (googleResult) {
      window.history.replaceState({}, '', '/login');
    }
  }, []);

  const handleGoogleCredential = useCallback(
    async (response: GoogleCredentialResponse) => {
      setError('');
      setIsSubmitting(true);

      try {
        await apiPost<LoginResponse>('/auth/google', {
          idToken: response.credential,
        });

        trackEvent('login_succeeded', {
          method: 'google',
        });

        router.replace('/dashboard');
        router.refresh();
      } catch (err) {
        trackEvent('login_failed', {
          method: 'google',
        });

        let result = 'failed';

        if (err instanceof ApiError && err.status === 409) {
          result = 'account-exists';
        } else if (err instanceof ApiError && err.status === 429) {
          result = 'rate-limited';
        }

        // The backend may have consumed the nonce.
        // Reload so the next page load obtains a fresh one.
        window.location.replace(`/login?googleResult=${result}`);
      } finally {
        setIsSubmitting(false);
      }
    },
    [router],
  );

  useEffect(() => {
    let cancelled = false;

    const retryDelays = [5000, 10000, 15000, 20000];

    async function getGoogleNonce(): Promise<{ nonce: string }> {
      for (let attempt = 0; ; attempt += 1) {
        if (cancelled) {
          throw new Error('Google sign-in initialization cancelled.');
        }

        try {
          return await apiGet<{ nonce: string }>('/auth/google/nonce');
        } catch (error) {
          const isRetryable =
            error instanceof ApiConnectionError ||
            (error instanceof ApiError &&
              [502, 503, 504].includes(error.status));

          const delay = retryDelays[attempt];

          if (!isRetryable || delay === undefined) {
            throw error;
          }

          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, delay);
          });
        }
      }
    }

    async function initializeGoogle() {
      try {
        const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

        if (!clientId) {
          throw new Error('Google client ID is not configured.');
        }

        const { nonce } = await getGoogleNonce();

        if (cancelled || !googleButtonRef.current) {
          return;
        }

        await renderGoogleIdentityButton(googleButtonRef.current, {
          clientId,
          nonce,
          callback: handleGoogleCredential,
        });

        if (!cancelled) {
          setGoogleReady(true);
          setGoogleLoading(false);
        }
      } catch {
        if (!cancelled) {
          setGoogleLoading(false);
          setError(
            'Google sign-in is currently unavailable. Please try again later.',
          );
        }
      }
    }

    void initializeGoogle();

    return () => {
      cancelled = true;
    };
  }, [handleGoogleCredential]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError('');
    setIsSubmitting(true);

    try {
      await apiPost<LoginResponse>('/auth/login', {
        email,
        password,
      });

      trackEvent('login_succeeded', {
        method: 'password',
      });

      router.replace('/dashboard');
      router.refresh();
    } catch (err) {
      trackEvent('login_failed', {
        method: 'password',
      });

      if (err instanceof ApiError && err.status === 401) {
        setError('The email or password you entered is incorrect.');
      } else if (err instanceof ApiConnectionError) {
        setError("We couldn't connect to your workspace. Please try again.");
      } else if (err instanceof ApiError && err.status === 429) {
        setError('Too many attempts. Please wait and try again.');
      } else {
        setError(
          'Something went wrong while signing you in. Please try again.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      className="rounded-xl border border-[#bd985e] p-7 shadow-[0_5px_18px_rgba(81,51,21,0.12)] sm:p-9"
      style={{
        backgroundImage: "url('/artwork/parchment-texture.png')",
        backgroundSize: 'cover',
      }}
    >
      <div className="mb-7">
        <p className="font-serif text-xs font-bold uppercase tracking-[0.18em] text-muted">
          Welcome back
        </p>

        <h2 className="mt-2 font-serif text-3xl font-bold text-[#493321]">
          Sign in
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-muted">
          Sign in to continue your open-source journey.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label
            htmlFor="email"
            className="mb-2 block font-serif text-sm font-semibold text-[#493321]"
          >
            Email address
          </label>

          <input
            id="email"
            name="email"
            type="email"
            autoComplete="off"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="min-h-12 w-full rounded-md border border-[#c5aa7b] bg-[#fff9ed]/80 px-4 text-sm text-[#493321] placeholder:text-muted-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
          />
        </div>

        <div>
          <label
            htmlFor="password"
            className="mb-2 block font-serif text-sm font-semibold text-[#493321]"
          >
            Password
          </label>

          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              className="min-h-12 w-full rounded-md border border-[#c5aa7b] bg-[#fff9ed]/80 px-4 pr-12 text-sm text-[#493321] placeholder:text-muted-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
            />

            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center text-[#75643d] hover:text-[#493321]"
            >
              <PasswordVisibilityIcon visible={showPassword} />
            </button>
          </div>
        </div>

        <div className="-mt-3 flex justify-end">
          <Link
            href="/forgot-password"
            className="cursor-pointer font-serif text-sm font-semibold text-[#52613a] underline underline-offset-4 hover:text-[#39482b]"
          >
            Forgot password?
          </Link>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-md border border-[#b77b60] bg-[#f6e2d3] px-4 py-3 text-sm text-[#793e2d]"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="min-h-12 w-full cursor-pointer rounded-md border border-[#75643d] bg-[#657044] px-5 font-serif text-sm font-semibold text-[#fff4dc] hover:bg-[#53613d] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>

      <div className="mt-5 flex justify-center">
        {googleLoading && (
          <div className="flex min-h-10 items-center gap-2 font-serif text-xs text-muted">
            <span>Loading Google sign-in...</span>
          </div>
        )}

        <div
          ref={googleButtonRef}
          className={!googleReady ? 'hidden' : 'block'}
        />
      </div>

      <div className="mt-7 border-t border-[#c9ad7d]/80 pt-6 text-center">
        <p className="text-sm text-muted">
          Don&apos;t have an account?{' '}
          <Link
            href="/register"
            className="cursor-pointer font-semibold text-[#52613a] underline underline-offset-4 hover:text-[#39482b]"
          >
            Create account
          </Link>
        </p>
      </div>
    </section>
  );
}
