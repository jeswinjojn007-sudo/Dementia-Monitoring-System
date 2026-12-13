"use client";

import { useTheme } from "@/components/theme-provider";

export function LoadingScreen({
  message = "Verifying secure session...",
}: {
  message?: string;
}) {
  const { isDark } = useTheme();

  return (
    <div
      className={`flex min-h-screen flex-col items-center justify-center px-6 transition-colors ${
        isDark ? "bg-[#121613] text-[#f2efe8]" : "bg-[#f2efe8] text-[#171916]"
      }`}
    >
      <div
        className={`flex flex-col items-center rounded-2xl border p-8 text-center shadow-sm ${
          isDark
            ? "border-[#2c352d] bg-[#1a201b]"
            : "border-[#d8d5ca] bg-[#f8f6f0]"
        }`}
      >
        <span
          className={`relative block h-10 w-10 rotate-45 rounded-[6px] ${
            isDark ? "bg-[#2d382f]" : "bg-[#20231f]"
          }`}
        >
          <span className="absolute inset-[8px] animate-pulse rounded-[3px] bg-[#46a77e]" />
        </span>

        <div className="mt-6 flex items-center gap-3">
          <span
            aria-hidden="true"
            className="h-4 w-4 animate-spin rounded-full border-2 border-[#46a77e] border-t-transparent"
          />
          <p className="text-sm font-semibold tracking-tight">{message}</p>
        </div>

        <p
          className={`mt-2 text-xs ${
            isDark ? "text-[#8b948a]" : "text-[#73776e]"
          }`}
        >
          Dementia Monitoring · Authorized Access Verification
        </p>
      </div>
    </div>
  );
}
