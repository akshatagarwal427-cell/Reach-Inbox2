'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE_URL, api, setStoredToken } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError('Please enter your email and password.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await api.loginWithEmail(email.trim(), password);
      setStoredToken(res.token);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  function handleGoogleLogin() {
    window.location.href = `${API_BASE_URL}/api/auth/google`;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4">
      <div className="w-full max-w-[440px] rounded-xl border border-gray-200 bg-white px-10 py-11">
        <h1 className="mb-7 text-center text-[28px] font-bold tracking-tight text-gray-900">
          Login
        </h1>

        <button
          type="button"
          onClick={handleGoogleLogin}
          className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-[#E9F7EE] py-3 text-[14px] font-medium text-gray-800 transition-colors hover:bg-[#DCF2E4]"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 5.04c1.94 0 3.51.68 4.74 1.81l3.48-3.48C18.1 1.38 15.32.25 12 .25 7.31.25 3.25 2.94 1.25 6.86l4.06 3.15C6.28 7.08 8.91 5.04 12 5.04z"
            />
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.17-2 3.71-4.94 3.71-8.7z"
            />
            <path
              fill="#FBBC05"
              d="M5.31 14.79A7.17 7.17 0 0 1 4.92 12c0-.97.17-1.91.39-2.79L1.25 6.06A11.96 11.96 0 0 0 0 12c0 1.94.46 3.77 1.25 5.4l4.06-2.61z"
            />
            <path
              fill="#34A853"
              d="M12 23.75c3.24 0 5.95-1.07 7.94-2.9l-3.71-2.88c-1.07.72-2.45 1.15-4.23 1.15-3.09 0-5.72-2.04-6.69-4.83l-4.06 3.15c2 3.92 6.06 6.31 10.75 6.31z"
            />
          </svg>
          <span>Login with Google</span>
        </button>

        <div className="my-6 flex items-center gap-3 text-[12px] text-gray-400">
          <span className="h-px flex-1 bg-gray-200" />
          <span>or sign up through email</span>
          <span className="h-px flex-1 bg-gray-200" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <div>
            <label htmlFor="email" className="sr-only">
              Email ID
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Email ID"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg bg-[#F4F5F7] px-4 py-3 text-[14px] text-gray-800 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-[#00A83F]/30"
              required
            />
          </div>

          <div>
            <label htmlFor="password" className="sr-only">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg bg-[#F4F5F7] px-4 py-3 text-[14px] text-gray-800 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-[#00A83F]/30"
              required
            />
          </div>

          {error && (
            <p role="alert" className="text-[13px] text-red-600">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 w-full rounded-lg bg-[#00A83F] py-3 text-[14px] font-medium text-white transition-colors hover:bg-[#009437] disabled:opacity-60"
          >
            {loading ? 'Signing in...' : 'Login'}
          </button>
        </form>
      </div>
    </main>
  );
}
