"use client";

import Link from "next/link";
import { Header } from "@/components/header";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/components/auth-provider";
import { getDashboardPathForRole } from "@/lib/user-profile";

export default function AccessDeniedPage() {
  const { isDark } = useTheme();
  const { profile, logout } = useAuth();

  return (
    <div
      className={`flex min-h-screen flex-col transition-colors ${
        isDark ? "bg-[#121613] text-[#f2efe8]" : "bg-[#f2efe8] text-[#171916]"
      }`}
    >
      <Header />

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-5 py-12 text-center">
        <div
          className={`rounded-3xl border p-8 shadow-sm ${
            isDark
              ? "border-[#2c352d] bg-[#1a201b]"
              : "border-[#d8d5ca] bg-[#f8f6f0]"
          }`}
        >
          <span className="inline-flex rounded-full bg-[#d64545]/15 px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-[#d64545]">
            Access Denied
          </span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
            Restricted Area
          </h1>
          <p
            className={`mt-3 text-sm leading-6 ${
              isDark ? "text-[#a8b0a7]" : "text-[#555a52]"
            }`}
          >
            Your current account role (
            <strong>{profile?.role ?? "unverified"}</strong>) does not have
            permission to view this page.
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
            {profile ? (
              <Link
                href={getDashboardPathForRole(profile.role)}
                className="inline-flex items-center justify-center rounded-full bg-[#46a77e] px-6 py-3 text-sm font-semibold text-[#10251b] transition-colors hover:bg-[#378f6b] hover:text-white"
              >
                Return to My Dashboard
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-full bg-[#46a77e] px-6 py-3 text-sm font-semibold text-[#10251b] transition-colors hover:bg-[#378f6b] hover:text-white"
              >
                Go to Sign In
              </Link>
            )}

            {profile && (
              <button
                type="button"
                onClick={() => logout()}
                className={`inline-flex items-center justify-center rounded-full border px-6 py-3 text-sm font-semibold transition-colors ${
                  isDark
                    ? "border-[#2c352d] text-[#a8b0a7] hover:text-[#f2efe8]"
                    : "border-[#d8d5ca] text-[#555a52] hover:text-[#171916]"
                }`}
              >
                Sign Out
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
