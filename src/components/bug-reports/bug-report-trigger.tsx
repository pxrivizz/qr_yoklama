"use client";

import { MaterialIcon } from "@/components/ui/icons";

export const OPEN_BUG_REPORT_EVENT = "dersdevam:open-bug-report";

export function BugReportTrigger() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_BUG_REPORT_EVENT))}
      className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-container-lowest px-3 text-sm font-semibold text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface"
      aria-label="Hata bildir veya önceki bildirimlerini görüntüle"
      title="Hata bildir"
    >
      <MaterialIcon name="bug_report" className="text-lg" />
      <span className="sr-only sm:not-sr-only">Hata bildir</span>
    </button>
  );
}
