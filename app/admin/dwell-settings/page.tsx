"use client";

import Link from "next/link";
import { ProtectedRoute } from "@/components/protected-route";
import { Header } from "@/components/header";
import { useTheme } from "@/components/theme-provider";
import { DwellTimeSettingsView } from "@/components/dwell-time-settings";

function AdminDwellSettingsContent() {
  const { isDark } = useTheme();

  return (
    <div
      className={`flex min-h-screen flex-col transition-colors duration-200 ${
        isDark ? "bg-[#0f1411] text-[#eef2ec]" : "bg-[#f2efe8] text-[#171d18]"
      }`}
    >
      <div className="py-3">
        <Header />
      </div>

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-5 py-6 sm:px-8">
        <div>
          <Link
            href="/admin/dashboard"
            className={`inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider hover:underline ${
              isDark ? "text-[#6eb795]" : "text-[#2f7d5d]"
            }`}
          >
            ← Back to Admin Command Console
          </Link>
        </div>

        <DwellTimeSettingsView />
      </main>
    </div>
  );
}

export default function AdminDwellSettingsPage() {
  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <AdminDwellSettingsContent />
    </ProtectedRoute>
  );
}
