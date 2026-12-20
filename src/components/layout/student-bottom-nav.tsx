"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { MaterialIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

/** Mobilde alt menü: dersler, QR okutma ve profil. Masaüstünde gizlidir. */
export function StudentBottomNav() {
  const pathname = usePathname();
  const onHome = pathname === "/ogrenci" || pathname.startsWith("/ogrenci/ders");

  return (
    <nav
      aria-label="Öğrenci menüsü"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface-container-lowest pb-[env(safe-area-inset-bottom)] sm:hidden"
    >
      <div className="mx-auto flex h-[76px] max-w-md items-center justify-around text-[11px] font-semibold">
        <Link
          href="/ogrenci#dersler"
          aria-current={onHome ? "page" : undefined}
          className={cn(
            "flex min-h-11 min-w-16 flex-col items-center justify-center gap-1",
            onHome ? "text-on-surface" : "text-on-surface-variant",
          )}
        >
          <MaterialIcon name="home" filled={onHome} className="text-[22px]" />
          Derslerim
        </Link>
        <Link
          href="/tara"
          aria-label="QR Kodunu Tara"
          className="-mt-6 grid size-14 place-items-center rounded-[18px] bg-accent text-on-accent shadow-[0_8px_20px_rgba(14,22,38,0.25)] transition-colors hover:bg-accent-hover"
        >
          <MaterialIcon name="qr_code_scanner" className="text-[26px]" />
        </Link>
        <Link
          href="/ogrenci#profil"
          className="flex min-h-11 min-w-16 flex-col items-center justify-center gap-1 text-on-surface-variant"
        >
          <MaterialIcon name="person" className="text-[22px]" />
          Öğrenci Profili
        </Link>
      </div>
    </nav>
  );
}
