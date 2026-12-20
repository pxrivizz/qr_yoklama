import Image from "next/image";
import Link from "next/link";

import { BugReportTrigger } from "@/components/bug-reports/bug-report-trigger";
import { BrandMark } from "@/components/brand/brand-mark";
import { StudentBottomNav } from "@/components/layout/student-bottom-nav";
import { StudentNotifications } from "@/components/student/student-notifications";
import { MaterialIcon } from "@/components/ui/icons";

type StudentShellProps = {
  student: {
    name: string | null;
    email: string;
    image: string | null;
  };
  children: React.ReactNode;
  onSignOut: () => void;
};

export function StudentShell({ student, children, onSignOut }: StudentShellProps) {
  return (
    <div className="min-h-dvh bg-background pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-0">
      <header className="sticky top-0 z-20 bg-background/90 backdrop-blur-lg">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-5 pb-2 pt-5 sm:px-6 lg:px-8">
          <Link href="/ogrenci" className="flex min-w-0 shrink items-center gap-2.5 rounded-[10px]">
            <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-surface-container-high">
              <BrandMark className="size-7" priority />
            </span>
            <span className="truncate font-display text-[15px] font-semibold text-on-surface">DersDevam</span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <BugReportTrigger />
            <StudentNotifications />
            <span className="hidden items-center gap-2 sm:flex">
              <span className="grid size-11 place-items-center overflow-hidden rounded-xl border border-line bg-surface-container-lowest">
                {student.image ? (
                  <Image src={student.image} alt="" width={44} height={44} unoptimized className="size-full object-cover" />
                ) : (
                  <MaterialIcon name="person" className="text-xl text-on-surface-variant" />
                )}
              </span>
              <span className="max-w-40 truncate text-sm font-semibold text-on-surface">
                {student.name ?? student.email}
              </span>
            </span>
            <form action={onSignOut}>
              <button
                type="submit"
                className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-container-lowest px-3 text-sm font-semibold text-on-surface-variant transition-colors hover:border-error/40 hover:bg-error-container/40 hover:text-error"
                title="Çıkış yap"
              >
                <MaterialIcon name="logout" className="text-lg" />
                <span className="sr-only sm:not-sr-only">Çıkış yap</span>
              </button>
            </form>
          </div>
        </div>
      </header>
      {children}
      <StudentBottomNav />
    </div>
  );
}
