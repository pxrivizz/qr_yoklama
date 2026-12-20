import Link from "next/link";

import { cn } from "@/lib/cn";
import type { AtRiskStudent } from "@/lib/dashboard/service";

/** Kartta ilk bakışta gösterilen öğrenci sayısı; kalanlar "hepsini gör" ile açılır. */
const VISIBLE_COUNT = 5;

function RiskRow({ student }: { student: AtRiskStudent }) {
  return (
    <li>
      <Link
        href={`/ogretmen/ders/${student.courseId}/ogrenciler?filtre=riskli`}
        className="-mx-3 flex min-h-12 items-center justify-between gap-3 rounded-[10px] px-3 py-2.5 transition-colors hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <span className="min-w-0 truncate text-sm">
          <span className="font-semibold text-on-surface">{student.fullName}</span>
          <span className="text-on-surface-variant">
            {" "}· {student.courseCode}
            {student.branchCode ? ` · Şube ${student.branchCode}` : ""}
          </span>
        </span>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums",
            student.isFailed ? "bg-error-container text-error" : "bg-warning-container text-warning",
          )}
        >
          {student.absentCount}/{student.limit}
        </span>
      </Link>
    </li>
  );
}

export function AtRiskStudentsCard({ students }: { students: AtRiskStudent[] }) {
  if (students.length === 0) return null;

  const visible = students.slice(0, VISIBLE_COUNT);
  const hidden = students.slice(VISIBLE_COUNT);

  return (
    <section
      aria-labelledby="at-risk-title"
      className="mt-4 rounded-[20px] border border-line bg-surface-container-lowest px-6 py-6 sm:px-7"
    >
      <h2 id="at-risk-title" className="text-[17px] font-bold text-on-surface">Dikkat gerektirenler</h2>
      <p className="mt-1 text-[13px] text-on-surface-variant">Devamsızlık sınırına 1 hakkı kalanlar</p>
      <ul className="mt-3 space-y-0.5">
        {visible.map((student) => (
          <RiskRow key={student.enrollmentId} student={student} />
        ))}
      </ul>
      {hidden.length > 0 && (
        <details className="group mt-1">
          <summary className="-mx-3 flex min-h-11 cursor-pointer list-none items-center rounded-[10px] px-3 text-[13px] font-semibold text-accent hover:bg-surface-container-low group-open:hidden [&::-webkit-details-marker]:hidden">
            {students.length} öğrencinin hepsini gör
          </summary>
          <ul className="space-y-0.5">
            {hidden.map((student) => (
              <RiskRow key={student.enrollmentId} student={student} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
