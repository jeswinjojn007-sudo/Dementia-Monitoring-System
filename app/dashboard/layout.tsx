import type { ReactNode } from "react";
import { ProtectedRoute } from "@/components/protected-route";
import { DashboardShell } from "@/components/dashboard-shell";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={["caregiver", "admin"]}>
      <DashboardShell>{children}</DashboardShell>
    </ProtectedRoute>
  );
}
