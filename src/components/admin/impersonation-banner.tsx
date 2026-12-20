"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { MaterialIcon } from "@/components/ui/icons";

export function ImpersonationBanner() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function stop() {
    setPending(true);
    const response = await fetch("/api/admin/impersonation", { method: "DELETE" });
    if (response.ok) {
      router.push("/admin");
      router.refresh();
      return;
    }
    setPending(false);
  }

  return (
    <div className="fixed left-0 right-0 top-16 z-30 border-b border-warning-line bg-warning-container px-4 py-2 text-on-warning-container lg:left-sidebar-width">
      <div className="flex items-center justify-between gap-4">
        <p className="flex items-center gap-2 text-xs font-semibold sm:text-sm">
          <MaterialIcon name="visibility" className="text-base" />
          Öğretmen hesabını admin olarak görüntülüyorsunuz.
        </p>
        <button type="button" onClick={() => void stop()} disabled={pending} className="shrink-0 min-h-9 rounded-[10px] bg-ink px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-ink-line disabled:opacity-50">
          {pending ? "Dönülüyor…" : "Admin Panele Dön"}
        </button>
      </div>
    </div>
  );
}
