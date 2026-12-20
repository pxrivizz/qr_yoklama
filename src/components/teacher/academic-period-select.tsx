"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

type AcademicPeriodSelectProps = {
  periods: Array<{ id: string; name: string }>;
  selectedId: string;
};

export function AcademicPeriodSelect({ periods, selectedId }: AcademicPeriodSelectProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <label className="block min-w-48 text-xs font-semibold text-on-surface-variant">
      Akademik dönem
      <select
        value={selectedId}
        disabled={pending}
        onChange={(event) => {
          const periodId = event.target.value;
          startTransition(() => router.replace(`/ogretmen?period=${encodeURIComponent(periodId)}`));
        }}
        className="mt-1 min-h-10 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-3 text-sm font-medium text-on-surface outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
      >
        {periods.map((period) => (
          <option key={period.id} value={period.id}>{period.name}</option>
        ))}
      </select>
    </label>
  );
}
