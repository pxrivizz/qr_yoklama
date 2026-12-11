import Image from "next/image";
import Link from "next/link";

import { BrandMark } from "@/components/brand/brand-mark";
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
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-20 border-b border-outline-variant bg-surface-container-lowest/85 backdrop-blur-lg">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 sm:px-6 sm:py-4 lg:px-8">
          <Link href="/ogrenci" className="flex min-w-0 shrink items-center gap-2 font-h3 text-h3 text-primary">
            <BrandMark className="size-8" priority />
            <span className="truncate text-sm font-bold sm:text-base">DersDevam</span>
          </Link>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <StudentNotifications />
            <div className="flex items-center gap-1.5">
              <div className="flex size-8 items-center justify-center overflow-hidden rounded-full border border-outline-variant bg-surface-container">
                {student.image ? (
                  <Image src={student.image} alt="" width={32} height={32} unoptimized className="size-full object-cover" />
                ) : (
                  <MaterialIcon name="person" className="text-lg text-on-surface-variant" />
                )}
              </div>
              <span className="hidden max-w-40 truncate font-label-sm text-label-sm text-on-surface sm:inline">
                {student.name ?? student.email}
              </span>
            </div>
            <form action={onSignOut}>
              <button
                type="submit"
                className="flex h-9 items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 text-xs font-medium text-on-surface-variant transition-colors hover:border-error/40 hover:bg-error-container/20 hover:text-error"
                title="Çıkış yap"
              >
                <MaterialIcon name="logout" className="text-base" />
                <span className="hidden sm:inline">Çıkış yap</span>
              </button>
            </form>
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
