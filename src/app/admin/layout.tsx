import { redirect } from "next/navigation";

import { signOut } from "@/auth";
import { AdminShell } from "@/components/admin/admin-shell";
import { requireAdmin } from "@/lib/auth/authorization";

export default async function AdminPortalLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
    redirect("/giris");
  }

  async function handleSignOut() {
    "use server";
    await signOut({ redirectTo: "/giris" });
  }

  return (
    <AdminShell email={admin.email} onSignOut={handleSignOut}>
      {children}
    </AdminShell>
  );
}
