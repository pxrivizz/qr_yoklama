import { auth, signOut } from "@/auth";
import { TeacherShell } from "@/components/layout/teacher-shell";
import { requireTeacher } from "@/lib/auth/authorization";

export default async function TeacherPortalLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [teacher, session] = await Promise.all([requireTeacher(), auth()]);

  async function handleSignOut() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  return (
    <TeacherShell
      userName={teacher.name ?? teacher.email}
      userImage={teacher.image}
      onSignOut={handleSignOut}
      isImpersonating={session?.user.role === "ADMIN"}
    >
      {children}
    </TeacherShell>
  );
}
