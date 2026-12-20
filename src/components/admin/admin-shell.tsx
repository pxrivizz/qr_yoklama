"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";

import { BrandMark } from "@/components/brand/brand-mark";
import { MaterialIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

type AdminShellProps = {
  email: string;
  children: React.ReactNode;
  onSignOut: () => void;
};

const navItems = [
  { label: "Genel bakış", href: "#genel-bakis", icon: "space_dashboard" },
  { label: "Destek kayıtları", href: "#destek", icon: "support_agent" },
  { label: "Sistem logları", href: "/admin/loglar", icon: "receipt_long" },
  { label: "Akademik dönemler", href: "#donemler", icon: "date_range" },
  { label: "Öğretmenler", href: "#ogretmenler", icon: "group" },
  { label: "Yöneticiler", href: "#yoneticiler", icon: "admin_panel_settings" },
];

export function AdminShell({ email, children, onSignOut }: AdminShellProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const [activeHref, setActiveHref] = useState("#genel-bakis");
  const sidebarRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktop(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (pathname !== "/admin") return;

    const sections = navItems
      .filter((item) => item.href.startsWith("#"))
      .map((item) => document.querySelector(item.href))
      .filter((section): section is Element => Boolean(section));
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) setActiveHref(`#${visible.target.id}`);
      },
      { rootMargin: "-20% 0px -65%", threshold: [0, 0.1, 0.5] },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const menuButton = menuButtonRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        return;
      }
      if (event.key !== "Tab" || !sidebarRef.current) return;
      const focusable = Array.from(sidebarRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"));
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      menuButton?.focus();
    };
  }, [close, open]);

  const sidebar = (
    <div className="flex h-full flex-col border-r border-line bg-surface-container-lowest text-on-surface">
      <div className="flex items-center justify-between px-6 pb-4 pt-6">
        <Link href="/admin#genel-bakis" onClick={close} className="flex items-center gap-3 rounded-xl focus-visible:outline-ink">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-container">
            <BrandMark className="size-8" priority />
          </span>
          <div>
            <p className="font-display text-[15px] font-semibold">DersDevam</p>
            <p className="mt-0.5 text-xs text-on-surface-variant">Yönetim Portalı</p>
          </div>
        </Link>
        <button ref={closeButtonRef} type="button" onClick={close} className="grid size-11 place-items-center rounded-xl text-on-surface-variant hover:bg-surface-container hover:text-on-surface lg:hidden" aria-label="Menüyü kapat">
          <MaterialIcon name="close" className="text-xl" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 px-4 py-4" aria-label="Yönetim menüsü">
        {navItems.map((item) => {
          const isActive = item.href.startsWith("/")
            ? pathname === item.href
            : pathname === "/admin" && activeHref === item.href;

          return (
            <Link
              key={item.href}
              href={pathname === "/admin" || !item.href.startsWith("#") ? item.href : `/admin${item.href}`}
              onClick={() => { setActiveHref(item.href); close(); }}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "group flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-sm font-medium transition-colors",
                isActive
                  ? "bg-surface-container font-semibold text-on-surface"
                  : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface",
              )}
            >
              <MaterialIcon
                name={item.icon}
                className={cn("text-[20px]", isActive ? "filled text-on-surface" : "text-on-surface-variant group-hover:text-on-surface")}
              />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="p-4">
        <div className="rounded-2xl border border-line bg-surface-container-low p-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold text-on-accent">Y</span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-on-surface">Yönetici</p>
              <p className="truncate text-xs text-on-surface-variant">{email}</p>
            </div>
          </div>
          <form action={onSignOut} className="mt-3 border-t border-line pt-2">
            <button type="submit" className="flex min-h-11 w-full items-center gap-2 rounded-[10px] px-2 text-[13px] font-medium text-on-surface-variant transition-colors hover:bg-error-container hover:text-error">
              <MaterialIcon name="logout" className="text-base" />
              Çıkış yap
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-background">
      <a href="#ana-icerik" className="fixed left-4 top-3 z-[100] -translate-y-20 rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white shadow-lg transition-transform focus:translate-y-0">
        Ana içeriğe geç
      </a>
      {open && <button type="button" aria-label="Menüyü kapat" onClick={close} className="fixed inset-0 z-40 bg-ink/60 backdrop-blur-sm lg:hidden" />}
      <aside
        ref={sidebarRef}
        inert={!open && !isDesktop ? true : undefined}
        aria-hidden={!open && !isDesktop}
        className={cn("fixed inset-y-0 left-0 z-50 w-[248px] transition-transform duration-200 lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}
      >
        {sidebar}
      </aside>

      <header inert={open ? true : undefined} className="fixed inset-x-0 top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-surface-container-lowest/90 backdrop-blur-md px-4 sm:px-6 lg:left-[248px] lg:px-8">
        <div className="flex items-center gap-3">
          <button ref={menuButtonRef} type="button" onClick={() => setOpen(true)} className="grid size-11 place-items-center rounded-[10px] text-on-surface-variant hover:bg-surface-container lg:hidden" aria-label="Menüyü aç">
            <MaterialIcon name="menu" className="text-xl" />
          </button>
          <h1 className="font-display text-[17px] font-semibold text-on-surface sm:text-lg">Yönetim merkezi</h1>
        </div>
        <div className="flex min-h-9 items-center gap-2 rounded-full border border-line bg-surface-container-lowest px-3 text-xs font-semibold text-on-surface-variant">
          <span className="hidden sm:inline">Yönetici oturumu</span>
        </div>
      </header>

      <main id="ana-icerik" tabIndex={-1} inert={open ? true : undefined} className="pt-16 pb-24 lg:ml-[248px]">{children}</main>
    </div>
  );
}
