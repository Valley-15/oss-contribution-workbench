'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiPost, ApiError, ApiConnectionError } from '@/lib/api';

type LoginResponse = {
  message: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
};

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError('');
    setIsSubmitting(true);

    try {
      await apiPost<LoginResponse>('/auth/login', {
        email,
        password,
      });

      router.replace('/dashboard');
      router.refresh();
    } catch (err) {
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
        <p className="font-serif text-xs font-bold uppercase tracking-[0.18em] text-[#80613b]">
          Welcome back
        </p>

        <h2 className="mt-2 font-serif text-3xl font-bold text-[#493321]">
          Sign in
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-[#806d54]">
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
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
            className="min-h-12 w-full rounded-md border border-[#c5aa7b] bg-[#fff9ed]/80 px-4 text-sm text-[#493321] placeholder:text-[#a08b70] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
          />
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

      <div className="mt-7 border-t border-[#c9ad7d]/80 pt-6 text-center">
        <p className="text-sm text-[#745c42]">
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
