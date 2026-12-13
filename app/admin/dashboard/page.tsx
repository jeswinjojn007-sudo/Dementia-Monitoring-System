import { ProtectedRoute } from "@/components/protected-route";
import { AdminCommandCenter } from "@/components/admin/admin-command-center";

export default function AdminDashboardPage() {
  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <AdminCommandCenter />
    </ProtectedRoute>
  );
}
