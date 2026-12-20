"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { BrandMark } from "@/components/brand/brand-mark";
import { MaterialIcon } from "@/components/ui/icons";
import { institution } from "@/lib/brand";
import { cn } from "@/lib/cn";

type NavItem = {
  label: string;
  href: string;
  icon: string;
  activePrefix?: string;
};

const mainNavItems: NavItem[] = [
  { label: "Derslerim", href: "/ogretmen", icon: "dashboard" },
  { label: "Ders ayarları", href: "/ogretmen/dersler", icon: "menu_book", activePrefix: "/ogretmen/ders" },
];

function isActive(pathname: string, item: NavItem) {
  if (item.activePrefix) return pathname.startsWith(item.activePrefix);
  return pathname === item.href;
}

type SideNavProps = {
  open?: boolean;
  onClose?: () => void;
};

export function SideNav({ open = false, onClose }: SideNavProps) {
  const pathname = usePathname();
  const sidebarRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    if (openRef.current && onClose) {
      onClose();
    }
  }, [pathname, onClose]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose?.();
        return;
      }
      if (event.key !== "Tab" || !sidebarRef.current) return;

      const focusable = Array.from(
        sidebarRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"),
      );
      const first = focusable[0];
      const last = focusable.at(-1);

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [onClose, open]);

  const sidebarContent = (
    <div className="flex h-full flex-col gap-7 border-r border-line bg-surface-container-lowest px-4 py-6 text-on-surface">
      <div className="relative flex items-center gap-3 px-2">
        <Link href="/ogretmen" className="flex min-w-0 flex-1 items-center gap-3 rounded-xl focus-visible:outline-ink">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-container">
            <BrandMark className="size-8" priority />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-display text-[15px] font-semibold">{institution.shortName}</span>
            <span className="block text-xs text-on-surface-variant">DersDevam</span>
          </span>
        </Link>
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          className="grid size-11 shrink-0 place-items-center rounded-xl text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface lg:hidden"
          aria-label="Menüyü kapat"
        >
          <MaterialIcon name="close" className="text-xl" />
        </button>
      </div>

      <nav className="flex flex-1 flex-col gap-1 text-sm font-medium" aria-label="Ana menü">
        {mainNavItems.map((item) => {
          const active = isActive(pathname, item);
          return (
            <Link
              key={item.label}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-[10px] px-3 transition-colors duration-150",
                active ? "bg-surface-container text-on-surface font-semibold" : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface",
              )}
            >
              <MaterialIcon name={item.icon} className={cn("text-[20px]", active && "filled")} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

    </div>
  );

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-ink/60 backdrop-blur-sm transition-opacity lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        ref={sidebarRef}
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-label={open ? "Öğretmen menüsü" : undefined}
        className={cn(
          "fixed bottom-0 left-0 top-0 z-50 w-sidebar-width overscroll-contain transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:z-20 lg:visible lg:translate-x-0",
          open ? "visible translate-x-0 shadow-2xl" : "invisible -translate-x-full",
        )}
      >
        {sidebarContent}
      </aside>
    </>
  );
}
