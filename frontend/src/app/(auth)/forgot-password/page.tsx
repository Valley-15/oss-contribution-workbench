'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiPost, ApiError, ApiConnectionError } from '@/lib/api';

type ForgotPasswordResponse = {
  message: string;
};

type VerifyCodeResponse = {
  message: string;
};

type ResetPasswordResponse = {
  message: string;
};

type ResetStage = 'verification' | 'new-password' | 'success';

type RateLimitAction = 'request' | 'verify' | 'reset';

type RateLimitCountdowns = {
  request: number;
  verify: number;
  reset: number;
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

export default function ForgotPasswordPage() {
  const router = useRouter();

  const [stage, setStage] = useState<ResetStage>('verification');

  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [codeSent, setCodeSent] = useState(false);

  const [resendSeconds, setResendSeconds] = useState(0);

  const [rateLimits, setRateLimits] = useState<RateLimitCountdowns>({
    request: 0,
    verify: 0,
    reset: 0,
  });

  const [rateLimitedAction, setRateLimitedAction] =
    useState<RateLimitAction | null>(null);

  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  const passwordsDoNotMatch =
    confirmPassword.length > 0 && password !== confirmPassword;

  const hasActiveRateLimit =
    rateLimits.request > 0 || rateLimits.verify > 0 || rateLimits.reset > 0;

  // Run one timer for all independent rate-limit countdowns.
  useEffect(() => {
    if (!hasActiveRateLimit) return;

    const timer = window.setInterval(() => {
      setRateLimits((current) => ({
        request: Math.max(0, current.request - 1),
        verify: Math.max(0, current.verify - 1),
        reset: Math.max(0, current.reset - 1),
      }));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [hasActiveRateLimit]);

  // Separate 60-second resend cooldown.
  useEffect(() => {
    if (resendSeconds <= 0) return;

    const timer = window.setInterval(() => {
      setResendSeconds((current) => Math.max(0, current - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [resendSeconds > 0]);

  function formatTime(seconds: number) {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    return `${minutes}:${String(remainingSeconds).padStart(2, '0')}`;
  }

  function handleApiError(
    err: unknown,
    fallback: string,
    action: RateLimitAction,
  ) {
    if (err instanceof ApiError && err.status === 429) {
      if (err.retryAfter !== null && err.retryAfter > 0) {
        setRateLimits((current) => ({
          ...current,
          [action]: err.retryAfter!,
        }));

        setRateLimitedAction(action);
        setError('');
      } else {
        setError(err.message);
      }

      return;
    }

    if (err instanceof ApiError && err.status === 400) {
      setError(err.message);
    } else if (err instanceof ApiConnectionError) {
      setError("We couldn't connect to your workspace. Please try again.");
    } else {
      setError(fallback);
    }
  }

  function getRateLimitMessage(action: RateLimitAction) {
    const seconds = rateLimits[action];

    if (seconds <= 0 || rateLimitedAction !== action) {
      return '';
    }

    const actionNames: Record<RateLimitAction, string> = {
      request: 'password-reset requests',
      verify: 'verification attempts',
      reset: 'password-reset attempts',
    };

    return `Too many ${actionNames[action]}. Please try again in ${formatTime(seconds)}.`;
  }

  async function handleRequestCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError('');
    setSuccessMessage('');
    setIsSubmitting(true);

    try {
      await apiPost<ForgotPasswordResponse>('/auth/forgot-password', { email });

      setCodeSent(true);
      setCode('');
      setSuccessMessage(
        'If an account exists with this email, a verification code will be sent.',
      );

      setResendSeconds(60);
      setRateLimitedAction(null);
    } catch (err) {
      handleApiError(
        err,
        'Something went wrong while requesting your verification code.',
        'request',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleVerifyCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError('');
    setIsSubmitting(true);

    try {
      await apiPost<VerifyCodeResponse>('/auth/verify-reset-code', {
        email,
        code,
      });

      setStage('new-password');
      setSuccessMessage('');
      setRateLimitedAction(null);
    } catch (err) {
      handleApiError(
        err,
        'Something went wrong while verifying your code.',
        'verify',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResetPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);

    try {
      await apiPost<ResetPasswordResponse>('/auth/reset-password', {
        email,
        code,
        password,
        confirmPassword,
      });

      setStage('success');
      setRateLimitedAction(null);
    } catch (err) {
      handleApiError(
        err,
        'Something went wrong while resetting your password.',
        'reset',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResendCode() {
    if (resendSeconds > 0 || rateLimits.request > 0 || isSubmitting) {
      return;
    }

    setError('');
    setSuccessMessage('');
    setIsSubmitting(true);

    try {
      await apiPost<ForgotPasswordResponse>('/auth/forgot-password', { email });

      setCode('');
      setResendSeconds(60);
      setSuccessMessage(
        'If an account exists with this email, a new verification code will be sent.',
      );

      setRateLimitedAction(null);
    } catch (err) {
      handleApiError(
        err,
        'Something went wrong while requesting another code.',
        'request',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputClassName =
    'min-h-12 w-full rounded-md border border-[#c5aa7b] bg-[#fff9ed]/80 px-4 text-sm text-[#493321] placeholder:text-muted-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]';

  const buttonClassName =
    'min-h-12 w-full cursor-pointer rounded-md border border-[#75643d] bg-[#657044] px-5 font-serif text-sm font-semibold text-[#fff4dc] hover:bg-[#53613d] disabled:cursor-not-allowed disabled:opacity-60';

  return (
    <section
      className="rounded-xl border border-[#bd985e] p-7 shadow-[0_5px_18px_rgba(81,51,21,0.12)] sm:p-9"
      style={{
        backgroundImage: "url('/artwork/parchment-texture.png')",
        backgroundSize: 'cover',
      }}
    >
      {stage !== 'success' ? (
        <>
          <div className="mb-7 text-center">
            <p className="font-serif text-xs font-bold uppercase tracking-[0.18em] text-muted">
              Account recovery
            </p>

            <h2 className="mt-2 font-serif text-3xl font-bold text-[#493321]">
              Reset password
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-muted">
              {stage === 'verification'
                ? 'Enter your email address and we will send you a verification code to reset your password.'
                : `Enter a new password below to change your password for ${email}.`}
            </p>
          </div>

          {stage === 'verification' && (
            <form
              onSubmit={codeSent ? handleVerifyCode : handleRequestCode}
              className="space-y-5"
            >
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
                  autoComplete="email"
                  required
                  disabled={codeSent}
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setCode('');
                    setCodeSent(false);
                    setSuccessMessage('');
                    setError('');
                    setResendSeconds(0);
                    setRateLimitedAction(null);
                  }}
                  placeholder="you@example.com"
                  className={`${inputClassName} disabled:opacity-70`}
                />
              </div>

              {codeSent && (
                <div>
                  <label
                    htmlFor="code"
                    className="mb-2 block font-serif text-sm font-semibold text-[#493321]"
                  >
                    Verification code
                  </label>

                  <div className="flex min-h-12 items-center overflow-hidden rounded-md border border-[#c5aa7b] bg-[#fff9ed]/80 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#657044]">
                    <input
                      id="code"
                      name="code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      pattern="[0-9]{6}"
                      required
                      value={code}
                      onChange={(event) =>
                        setCode(
                          event.target.value.replace(/\D/g, '').slice(0, 6),
                        )
                      }
                      placeholder="Enter 6-digit code"
                      className="min-w-0 flex-1 bg-transparent px-4 text-sm text-[#493321] placeholder:text-muted-soft focus:outline-none"
                    />

                    <button
                      type="button"
                      onClick={handleResendCode}
                      disabled={
                        resendSeconds > 0 ||
                        rateLimits.request > 0 ||
                        isSubmitting
                      }
                      className="shrink-0 border-l border-[#c5aa7b] px-3 text-xs font-medium text-[#52613a] hover:text-[#39482b] disabled:cursor-not-allowed disabled:text-muted-soft"
                    >
                      {rateLimits.request > 0
                        ? `Try again in ${formatTime(rateLimits.request)}`
                        : resendSeconds > 0
                          ? `Resend in ${resendSeconds}s`
                          : 'Resend code'}
                    </button>
                  </div>
                </div>
              )}

              {successMessage && (
                <p role="status" className="text-sm text-[#52613a]">
                  {successMessage}
                </p>
              )}

              {error && (
                <p
                  role="alert"
                  className="rounded-md border border-[#b77b60] bg-[#f6e2d3] px-4 py-3 text-sm text-[#793e2d]"
                >
                  {error}
                </p>
              )}

              {getRateLimitMessage('request') && (
                <p
                  role="alert"
                  className="rounded-md border border-[#b77b60] bg-[#f6e2d3] px-4 py-3 text-sm text-[#793e2d]"
                >
                  {getRateLimitMessage('request')}
                </p>
              )}

              {getRateLimitMessage('verify') && (
                <p
                  role="alert"
                  className="rounded-md border border-[#b77b60] bg-[#f6e2d3] px-4 py-3 text-sm text-[#793e2d]"
                >
                  {getRateLimitMessage('verify')}
                </p>
              )}

              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  (codeSent
                    ? rateLimits.verify > 0 || code.length !== 6
                    : rateLimits.request > 0)
                }
                className={buttonClassName}
              >
                {isSubmitting
                  ? 'Please wait...'
                  : codeSent
                    ? 'Continue'
                    : 'Send verification code'}
              </button>
            </form>
          )}

          {stage === 'new-password' && (
            <form onSubmit={handleResetPassword} className="space-y-5">
              <div>
                <label
                  htmlFor="password"
                  className="mb-2 block font-serif text-sm font-semibold text-[#493321]"
                >
                  New password
                </label>

                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={12}
                    maxLength={128}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter new password"
                    className={`${inputClassName} pr-12`}
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                    className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center text-[#75643d] hover:text-[#493321]"
                  >
                    <PasswordVisibilityIcon visible={showPassword} />
                  </button>
                </div>

                <p className="mt-2 text-xs text-muted">
                  Use between 12 and 128 characters.
                </p>
              </div>

              <div>
                <label
                  htmlFor="confirmPassword"
                  className="mb-2 block font-serif text-sm font-semibold text-[#493321]"
                >
                  Confirm new password
                </label>

                <div className="relative">
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={12}
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Confirm new password"
                    aria-invalid={passwordsDoNotMatch}
                    className={`${inputClassName} pr-12 ${
                      passwordsDoNotMatch
                        ? 'border-[#b77b60] focus-visible:outline-[#b77b60]'
                        : ''
                    }`}
                  />

                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={
                      showConfirmPassword ? 'Hide password' : 'Show password'
                    }
                    className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center text-[#75643d] hover:text-[#493321]"
                  >
                    <PasswordVisibilityIcon visible={showConfirmPassword} />
                  </button>
                </div>

                {passwordsDoNotMatch && (
                  <p className="mt-2 text-xs text-[#793e2d]">
                    Passwords do not match.
                  </p>
                )}
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-md border border-[#b77b60] bg-[#f6e2d3] px-4 py-3 text-sm text-[#793e2d]"
                >
                  {error}
                </p>
              )}

              {getRateLimitMessage('reset') && (
                <p
                  role="alert"
                  className="rounded-md border border-[#b77b60] bg-[#f6e2d3] px-4 py-3 text-sm text-[#793e2d]"
                >
                  {getRateLimitMessage('reset')}
                </p>
              )}

              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  rateLimits.reset > 0 ||
                  !password ||
                  !confirmPassword ||
                  !passwordsMatch ||
                  password.length < 12
                }
                className={buttonClassName}
              >
                {isSubmitting ? 'Resetting password...' : 'Reset password'}
              </button>
            </form>
          )}

          <div className="mt-7 border-t border-[#c9ad7d]/80 pt-6 text-center">
            <Link
              href="/login"
              className="cursor-pointer font-serif text-sm font-semibold text-[#52613a] underline underline-offset-4 hover:text-[#39482b]"
            >
              Back to sign in
            </Link>
          </div>
        </>
      ) : (
        <div className="py-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#9eaa75] bg-[#e9edda] text-[#52613a]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-7 w-7"
            >
              <path
                d="M5 12.5l4.5 4.5L19 7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <h2 className="mt-5 font-serif text-3xl font-bold text-[#493321]">
            Password reset successful
          </h2>

          <p className="mt-3 text-sm leading-relaxed text-muted">
            Your password has been updated successfully. You can now sign in
            using your new password.
          </p>

          <button
            type="button"
            onClick={() => router.replace('/login')}
            className={`${buttonClassName} mt-7`}
          >
            Return to sign in
          </button>
        </div>
      )}
    </section>
  );
}
