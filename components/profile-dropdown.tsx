"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { useTheme } from "@/components/theme-provider";

export function ProfileDropdown() {
  const { profile, logout } = useAuth();
  const { isDark } = useTheme();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  if (!profile) return null;

  const initials = profile.name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`inline-flex items-center gap-2.5 rounded-full border px-3 py-1.5 text-left transition-all sm:px-3.5 ${
          isDark
            ? "border-[#38463a] bg-[#202820] text-[#f2efe8] hover:border-[#6eb795]"
            : "border-[#252923]/30 bg-[#f2efe8] text-[#171916] hover:border-[#378d6b]"
        }`}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#46a77e] text-xs font-bold text-[#10251b]">
          {initials || "U"}
        </span>
        <span className="hidden flex-col leading-tight md:flex">
          <span className="text-xs font-semibold">{profile.name}</span>
          <span
            className={`text-[10px] font-bold uppercase tracking-wider ${
              isDark ? "text-[#6eb795]" : "text-[#378d6b]"
            }`}
          >
            {profile.role}
          </span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute right-0 z-50 mt-2 w-64 rounded-2xl border p-4 shadow-lg ${
            isDark
              ? "border-[#2c352d] bg-[#1a201b] text-[#f2efe8]"
              : "border-[#d8d5ca] bg-[#f8f6f0] text-[#171916]"
          }`}
        >
          <div
            className={`border-b pb-3 ${
              isDark ? "border-[#2c352d]" : "border-[#e3e0d6]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-bold">{profile.name}</p>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  profile.role === "admin"
                    ? "bg-[#46a77e] text-[#10251b]"
                    : isDark
                      ? "bg-[#263329] text-[#9be0be]"
                      : "bg-[#e4f2eb] text-[#1d5c43]"
                }`}
              >
                {profile.role}
              </span>
            </div>
            <p
              className={`mt-1 truncate text-xs ${
                isDark ? "text-[#8b948a]" : "text-[#62665e]"
              }`}
            >
              {profile.email}
            </p>
          </div>

          <button
            type="button"
            role="menuitem"
            disabled={signingOut}
            onClick={handleSignOut}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#d64545] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#b83737] disabled:opacity-60"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-4 w-4"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            {signingOut ? "Signing Out..." : "Sign Out"}
          </button>
        </div>
      )}
    </div>
  );
}
