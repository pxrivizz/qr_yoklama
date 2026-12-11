import { signOut } from "@/auth";
import { redirect } from "next/navigation";
import { StudentShell } from "@/components/layout/student-shell";
import { requireStudent } from "@/lib/auth/authorization";

export default async function StudentPortalLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  let student;
  try {
    student = await requireStudent();
  } catch {
    redirect("/giris");
  }

  async function handleSignOut() {
    "use server";
    await signOut({ redirectTo: "/giris" });
  }

  return (
    <StudentShell student={student} onSignOut={handleSignOut}>
      {children}
    </StudentShell>
  );
}
