"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

const iconProps = {
  width: "1em",
  height: "1em",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
};

const MailIcon = () => (
  <svg {...iconProps}><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></svg>
);
const LockIcon = () => (
  <svg {...iconProps}><rect x="5" y="11" width="14" height="9" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);
const EyeIcon = () => (
  <svg {...iconProps}><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
);
const EyeOffIcon = () => (
  <svg {...iconProps}><path d="M3 3l18 18M10.6 6.2A9.9 9.9 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.1 3.8M6.5 7.6C3.9 9.3 2 12 2 12s3.5 6 10 6c1.6 0 3-.4 4.3-.9M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>
);

function Logo() {
  return (
    <svg className="h-12 w-12 sm:h-14 sm:w-14 lg:h-16 lg:w-16" viewBox="0 0 64 64" role="img" aria-label="Wardal Inventory">
      <rect width="64" height="64" rx="16" fill="#2563eb" />
      <path d="M13 24l9 25 10-18 10 18 9-25" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="26" y="11" width="12" height="12" rx="3" fill="#93c5fd" />
    </svg>
  );
}

const fieldClass =
  "w-full rounded-lg border border-slate-200 bg-white py-3 pl-11 text-base text-slate-800 lg:rounded-xl lg:py-4 lg:pl-14 lg:text-lg [&::-ms-clear]:hidden [&::-ms-reveal]:hidden [&::-webkit-credentials-auto-fill-button]:hidden outline-none transition placeholder:text-slate-500 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/15 disabled:bg-slate-50 disabled:text-slate-500";

export default function LoginPage() {
  const router = useRouter();
  const errorRef = useRef(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading) return;

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: email.trim(), password }),
      });

      // Respons non-JSON (misalnya halaman error server) tidak boleh membuat form macet.
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.message || "Login gagal. Periksa email dan password Anda.");
      }

      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "Tidak dapat terhubung ke server. Periksa koneksi internet Anda."
          : err.message || "Terjadi kesalahan. Silakan coba lagi."
      );
      setPassword("");
      setLoading(false);
      requestAnimationFrame(() => errorRef.current?.focus());
    }
  }

  const trackCapsLock = (e) => setCapsLock(e.getModifierState?.("CapsLock") ?? false);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#eef4ff] px-4 py-10">
      <div className="flex w-full max-w-sm flex-col sm:max-w-md md:max-w-lg lg:max-w-xl items-center">
        <Logo />

        <div className="mt-6 w-full rounded-xl bg-white px-5 py-7 shadow-sm shadow-slate-300/40 ring-1 ring-slate-200/70 sm:mt-8 sm:rounded-2xl sm:px-8 sm:py-9 lg:mt-10 lg:px-12 lg:py-12">
          <div className="text-center">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-800 sm:text-3xl lg:text-4xl">
              Selamat Datang
            </h1>
            <p className="mt-1.5 text-sm text-slate-500 sm:text-base lg:mt-2 lg:text-lg">
              Masuk untuk mengelola inventaris Wardal.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4 lg:mt-10 lg:space-y-6">
            <div>
              <label htmlFor="email" className="sr-only">Email</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xl lg:left-5 lg:text-2xl">
                  <MailIcon />
                </span>
                <input
                  id="email"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  autoFocus
                  required
                  disabled={loading}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "login-error" : undefined}
                  className={`${fieldClass} pr-4`}
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="sr-only">Password</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xl lg:left-5 lg:text-2xl">
                  <LockIcon />
                </span>
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  disabled={loading}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={trackCapsLock}
                  onKeyDown={trackCapsLock}
                  onBlur={() => setCapsLock(false)}
                  placeholder="Password"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "login-error" : capsLock ? "caps-hint" : undefined}
                  className={`${fieldClass} pr-12 lg:pr-16`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Tampilkan password" : "Sembunyikan password"}
                  aria-pressed={showPassword}
                  className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-xl lg:right-3 lg:h-12 lg:w-12 lg:text-2xl transition hover:cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500"
                >
                  {showPassword ? <EyeIcon /> : <EyeOffIcon /> }
                </button>
              </div>
              {capsLock && (
                <p id="caps-hint" className="mt-2 text-sm text-amber-700 lg:text-base">
                  Caps Lock sedang aktif.
                </p>
              )}
            </div>

            {error && (
              <div
                id="login-error"
                ref={errorRef}
                tabIndex={-1}
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 outline-none sm:text-base lg:px-5 lg:py-4"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3.5 text-base font-semibold text-white transition hover:bg-blue-700 lg:rounded-xl lg:py-4 lg:text-lg hover:cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loading && (
                <span className="h-4 w-4 lg:h-5 lg:w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
              )}
              {loading ? "Memproses..." : "Masuk"}
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-sm text-slate-500 sm:text-base lg:mt-8">
          Lupa password? <span className="font-medium text-blue-600">Hubungi administrator.</span>
        </p>
        <p className="mt-10 text-xs text-slate-400 sm:text-sm">
          © {new Date().getFullYear()} Wardal Inventory
        </p>
      </div>
    </main>
  );
}
