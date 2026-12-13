"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Header } from "@/components/header";
import { useTheme } from "@/components/theme-provider";
import { signInAndVerify } from "@/lib/auth-service";
import { getDashboardPathForRole } from "@/lib/user-profile";
import { useAuth } from "@/components/auth-provider";

export default function LoginPage() {
  const { isDark } = useTheme();
  const router = useRouter();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { setSession } = useAuth();
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError("Please enter both username/email and password.");
      return;
    }

    setSubmitting(true);
    try {
      const session = await signInAndVerify(username, password);
      setSession(session.user, session.profile);
      router.replace(getDashboardPathForRole(session.profile.role));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to sign in. Try again.",
      );
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`flex min-h-screen flex-col transition-colors duration-200 ${
        isDark ? "bg-[#121613] text-[#f2efe8]" : "bg-[#f2efe8] text-[#171916]"
      }`}
    >
      <Header />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-12">
        <div
          className={`rounded-3xl border p-7 shadow-sm sm:p-8 ${
            isDark
              ? "border-[#2c352d] bg-[#1a201b]"
              : "border-[#d8d5ca] bg-[#f8f6f0]"
          }`}
        >
          <p
            className={`text-xs font-bold uppercase tracking-[0.2em] ${
              isDark ? "text-[#6eb795]" : "text-[#378d6b]"
            }`}
          >
            Dementia Monitoring
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">
            Sign In
          </h1>
          <p
            className={`mt-1.5 text-sm ${
              isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
            }`}
          >
            Enter your Admin or Caregiver credentials.
          </p>

          {error && (
            <div
              role="alert"
              className={`mt-5 rounded-xl border px-4 py-3 text-sm ${
                isDark
                  ? "border-[#8f3232] bg-[#2a1515] text-[#f5bcbc]"
                  : "border-[#e0a8a8] bg-[#fdf2f2] text-[#8c1d1d]"
              }`}
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-bold uppercase tracking-wider"
              >
                Username / Email
              </label>
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className={`mt-1.5 w-full rounded-xl border px-4 py-3 text-sm outline-none ${
                  isDark
                    ? "border-[#2c352d] bg-[#141915] text-[#f2efe8] placeholder-[#687067] focus:border-[#46a77e]"
                    : "border-[#d8d5ca] bg-[#f2efe8] text-[#171916] placeholder-[#8b8f86] focus:border-[#378d6b]"
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-bold uppercase tracking-wider"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className={`w-full rounded-xl border py-3 pl-4 pr-16 text-sm outline-none ${
                    isDark
                      ? "border-[#2c352d] bg-[#141915] text-[#f2efe8] placeholder-[#687067] focus:border-[#46a77e]"
                      : "border-[#d8d5ca] bg-[#f2efe8] text-[#171916] placeholder-[#8b8f86] focus:border-[#378d6b]"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className={`absolute inset-y-0 right-0 pr-3.5 text-xs font-semibold ${
                    isDark
                      ? "text-[#8b948a] hover:text-[#f2efe8]"
                      : "text-[#62665e] hover:text-[#171916]"
                  }`}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 w-full rounded-full bg-[#46a77e] px-6 py-3.5 text-sm font-bold text-[#10251b] transition-colors hover:bg-[#378f6b] hover:text-white disabled:opacity-60"
            >
              {submitting ? "Signing In..." : "Sign In"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
