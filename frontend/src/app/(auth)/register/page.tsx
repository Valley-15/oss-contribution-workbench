'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiPost, ApiError, ApiConnectionError } from '@/lib/api';

type RegisterResponse = {
  message: string;
  user: {
    id: string;
    name: string;
    email: string;
    createdAt: string;
  };
};

export default function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Your passwords do not match.');
      return;
    }

    if (password.length < 12) {
      setError('Your password must contain at least 12 characters.');
      return;
    }

    setIsSubmitting(true);

    try {
      await apiPost<RegisterResponse>('/auth/register', {
        name,
        email,
        password,
      });

      setSuccess(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(
          'An account with this email already exists. Try signing in instead.',
        );
      } else if (err instanceof ApiError && err.status === 400) {
        setError(
          'Please check your details. Make sure your name, email and password are valid.',
        );
      } else if (err instanceof ApiConnectionError) {
        setError("We couldn't connect to your workspace. Please try again.");
      } else {
        setError(
          'Something went wrong while creating your account. Please try again.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  if (success) {
    return (
      <section
        className="rounded-xl border border-[#bd985e] p-7 text-center shadow-[0_5px_18px_rgba(81,51,21,0.12)] sm:p-9"
        style={{
          backgroundImage: "url('/artwork/parchment-texture.png')",
          backgroundSize: 'cover',
        }}
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#8c9560] bg-[#e5e8d3] font-serif text-2xl text-[#52613a]">
          ✓
        </div>

        <h2 className="mt-5 font-serif text-3xl font-bold text-[#493321]">
          Your account is ready
        </h2>

        <p className="mt-3 text-sm leading-relaxed text-[#806d54]">
          Your account has been created successfully. Sign in to enter your
          open-source workspace.
        </p>

        <Link
          href="/login"
          className="mt-7 flex min-h-12 cursor-pointer items-center justify-center rounded-md border border-[#75643d] bg-[#657044] px-5 font-serif text-sm font-semibold text-[#fff4dc] hover:bg-[#53613d]"
        >
          Continue to sign in
        </Link>
      </section>
    );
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
        <p className="font-serif text-xs font-bold uppercase tracking-[0.18em] text-[#80613b]">
          Begin your journey
        </p>

        <h2 className="mt-2 font-serif text-3xl font-bold text-[#493321]">
          Create account
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-[#806d54]">
          Create your personal open-source workspace.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label
            htmlFor="name"
            className="mb-2 block font-serif text-sm font-semibold text-[#493321]"
          >
            Full name
          </label>

          <input
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            required
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Your name"
            className="min-h-12 w-full rounded-md border border-[#c5aa7b] bg-[#fff9ed]/80 px-4 text-sm text-[#493321] placeholder:text-[#a08b70] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
          />
        </div>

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
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="min-h-12 w-full rounded-md border border-[#c5aa7b] bg-[#fff9ed]/80 px-4 text-sm text-[#493321] placeholder:text-[#a08b70] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
          />
        </div>

        <div>
          <label
            htmlFor="password"
            className="mb-2 block font-serif text-sm font-semibold text-[#493321]"
          >
            Password
          </label>

          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 12 characters"
            className="min-h-12 w-full rounded-md border border-[#c5aa7b] bg-[#fff9ed]/80 px-4 text-sm text-[#493321] placeholder:text-[#a08b70] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
          />
        </div>

        <div>
          <label
            htmlFor="confirmPassword"
            className="mb-2 block font-serif text-sm font-semibold text-[#493321]"
          >
            Confirm password
          </label>

          <input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            placeholder="Enter your password again"
            className="min-h-12 w-full rounded-md border border-[#c5aa7b] bg-[#fff9ed]/80 px-4 text-sm text-[#493321] placeholder:text-[#a08b70] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
          />
        </div>

        <p className="text-xs leading-relaxed text-[#806d54]">
          Use a password containing at least 12 characters.
        </p>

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
          {isSubmitting ? 'Creating account...' : 'Create account'}
        </button>
      </form>

      <div className="mt-7 border-t border-[#c9ad7d]/80 pt-6 text-center">
        <p className="text-sm text-[#745c42]">
          Already have an account?{' '}
          <Link
            href="/login"
            className="cursor-pointer font-semibold text-[#52613a] underline underline-offset-4 hover:text-[#39482b]"
          >
            Sign in
          </Link>
        </p>
      </div>
    </section>
  );
}
