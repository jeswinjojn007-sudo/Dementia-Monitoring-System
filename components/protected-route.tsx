"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: Array<"admin" | "caregiver">;
}

export function ProtectedRoute({
  children,
  allowedRoles,
}: ProtectedRouteProps) {
  const router = useRouter();
  const { user, profile, loading } = useAuth();

  const isAuthorized =
    !loading &&
    Boolean(user) &&
    Boolean(profile?.active) &&
    (!allowedRoles ||
      (profile?.role ? allowedRoles.includes(profile.role) : false));

  useEffect(() => {
    if (loading) return;
    if (!user || !profile || !profile.active) {
      router.replace("/login");
      return;
    }
    if (allowedRoles && !allowedRoles.includes(profile.role)) {
      router.replace("/dashboard");
    }
  }, [loading, user, profile, allowedRoles, router]);

  return (
    <>
      {!isAuthorized && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#f2efe8] text-[#171916]">
          <p className="text-sm font-medium opacity-75">Verifying access...</p>
        </div>
      )}
      <div className={isAuthorized ? undefined : "hidden"}>{children}</div>
    </>
  );
}
