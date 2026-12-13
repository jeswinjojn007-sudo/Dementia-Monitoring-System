"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ref, onValue, query, orderByChild, equalTo } from "firebase/database";
import { db } from "@/lib/firebase";
import { useTheme } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { useAuth } from "@/components/auth-provider";
import { ProfileDropdown } from "@/components/profile-dropdown";
import { getDashboardPathForRole } from "@/lib/user-profile";

export function Header() {
  const { isDark } = useTheme();
  const { user, profile, loading } = useAuth();
  const pathname = usePathname();
  const [unreadState, setUnreadState] = useState<{
    uid: string;
    count: number;
  } | null>(null);

  const isAuthenticated = Boolean(user && profile);
  const isAdmin = profile?.role === "admin";

  const unreadInboxCount =
    user?.uid && unreadState?.uid === user.uid ? unreadState.count : 0;

  useEffect(() => {
    const currentUid = user?.uid;
    if (!currentUid) {
      return;
    }

    const unreadQuery = query(
      ref(db, "Dementia2k26/inbox"),
      orderByChild("acknowledged"),
      equalTo(false),
    );

    const unsub = onValue(
      unreadQuery,
      (snap) => {
        const val = snap.val() as Record<string, unknown> | null;
        const count =
          val && typeof val === "object" ? Object.keys(val).length : 0;
        setUnreadState({ uid: currentUid, count });
      },
      () => {
        setUnreadState({ uid: currentUid, count: 0 });
      },
    );

    return () => unsub();
  }, [user?.uid]);

  return (
    <header className="mx-auto w-full max-w-[1500px] px-4 pt-3 sm:px-6 lg:px-0">
      <div
        className={`flex min-h-[76px] items-center justify-between gap-4 rounded-[18px] border-2 px-5 py-4 shadow-sm transition-colors sm:px-7 ${
          isDark
            ? "border-[#46a77e] bg-[#181e19]/90"
            : "border-[#378d6b] bg-[#f7f5ef]/90"
        }`}
      >
        <Link
          href="/"
          aria-label="Dementia Monitoring home"
          className="flex shrink-0 items-center gap-3"
        >
          <span
            className={`relative block h-8 w-8 rotate-45 rounded-[5px] ${
              isDark ? "bg-[#2d382f]" : "bg-[#20231f]"
            }`}
          >
            <span className="absolute inset-[7px] rounded-[2px] bg-[#6eb795]" />
          </span>
          <span className="flex flex-col text-[15px] font-extrabold leading-[0.95] tracking-tight sm:text-[17px]">
            <span>Dementia</span>
            <span>Monitoring</span>
          </span>
        </Link>

        <nav
          aria-label="Main navigation"
          className="flex items-center gap-3 text-sm font-medium sm:gap-5"
        >
          {/* Public Navigation (Before Login) */}
          {!isAuthenticated && (
            <>
              <Link
                href="/#about"
                className={`hidden transition-colors sm:inline ${
                  isDark ? "hover:text-[#6eb795]" : "hover:text-[#378d6b]"
                }`}
              >
                About Us
              </Link>
              <Link
                href="/#instructions"
                className={`hidden transition-colors sm:inline ${
                  isDark ? "hover:text-[#6eb795]" : "hover:text-[#378d6b]"
                }`}
              >
                Instructions
              </Link>
            </>
          )}

          {/* Admin Navigation */}
          {isAdmin && (
            <>
              <Link
                href="/admin/dashboard"
                className={`hidden transition-colors sm:inline ${
                  pathname === "/admin/dashboard"
                    ? isDark
                      ? "font-bold text-[#6eb795]"
                      : "font-bold text-[#378d6b]"
                    : isDark
                      ? "hover:text-[#6eb795]"
                      : "hover:text-[#378d6b]"
                }`}
              >
                Admin Console
              </Link>
              <Link
                href="/dashboard/inbox"
                className={`inline-flex items-center gap-1.5 transition-colors ${
                  pathname === "/dashboard/inbox"
                    ? isDark
                      ? "font-bold text-[#6eb795]"
                      : "font-bold text-[#378d6b]"
                    : isDark
                      ? "hover:text-[#6eb795]"
                      : "hover:text-[#378d6b]"
                }`}
              >
                <span>Alert Inbox</span>
                {unreadInboxCount > 0 && (
                  <span className="rounded-full bg-[#d64545] px-2 py-0.5 text-[11px] font-bold text-white">
                    ({unreadInboxCount})
                  </span>
                )}
              </Link>
            </>
          )}

          <ThemeToggle />

          {!loading && isAuthenticated && profile ? (
            <>
              {pathname === "/" && (
                <Link
                  href={getDashboardPathForRole(profile.role)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#46a77e] px-4 py-2 text-xs font-semibold text-[#10251b] transition-colors hover:bg-[#378f6b] hover:text-white sm:text-sm"
                >
                  Dashboard <span aria-hidden="true">↗</span>
                </Link>
              )}
              <ProfileDropdown />
            </>
          ) : (
            pathname !== "/login" && (
              <Link
                href="/login"
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 transition-all sm:px-5 sm:py-2.5 ${
                  isDark
                    ? "border-[#38463a] hover:border-[#46a77e] hover:bg-[#46a77e] hover:text-[#10251b]"
                    : "border-[#252923] hover:border-[#378d6b] hover:bg-[#378d6b] hover:text-white"
                }`}
              >
                Sign In <span aria-hidden="true">↗</span>
              </Link>
            )
          )}
        </nav>
      </div>
    </header>
  );
}
