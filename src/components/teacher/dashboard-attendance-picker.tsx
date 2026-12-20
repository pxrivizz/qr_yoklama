"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentProps } from "react";

import { AttendanceStartModal } from "@/components/teacher/attendance-start-modal";
import { MaterialIcon } from "@/components/ui/icons";
import { istanbulTimeOfDay, pickCurrentCourseId, type TodaySlot } from "@/lib/attendance/current-course";

type ModalProps = ComponentProps<typeof AttendanceStartModal>;

type AttendanceCourse = Omit<ModalProps, "courseId" | "courseName" | "renderTrigger"> & {
  id: string;
  name: string;
  code: string;
  todayScheduleLabel?: string;
  todaySlots?: TodaySlot[];
  /** Dersin açık bir yoklaması varsa başlatmak yerine yoklama ekranına dönülür. */
  hasActiveSession?: boolean;
};

/** Ders saati gelen dersi seçmek için kontrol aralığı. */
const AUTO_SELECT_INTERVAL_MS = 30_000;

function StartAttendanceButton({ onClick }: { onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="flex min-h-12 w-full items-center justify-center rounded-xl bg-accent px-5 py-2.5 text-[15px] font-semibold text-on-accent transition-colors enabled:cursor-pointer enabled:hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
    >
      Yoklamayı başlat
    </button>
  );
}

export function DashboardAttendancePicker({
  courses,
  initialCourseId = "",
}: {
  courses: AttendanceCourse[];
  /** Sunucunun ders saatine göre seçtiği ders; hydration uyumu için sunucuda hesaplanır. */
  initialCourseId?: string;
}) {
  const [courseId, setCourseId] = useState(initialCourseId);
  const userPickedRef = useRef(false);

  // Sayfa açık kalırsa ders saati gelen ders kendiliğinden seçilir; hoca elle seçtiyse dokunulmaz.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (userPickedRef.current) return;
      setCourseId(pickCurrentCourseId(courses, istanbulTimeOfDay()));
    }, AUTO_SELECT_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [courses]);
  const course = courses.find((item) => item.id === courseId) ??
    (courses.length === 1 ? courses[0] : undefined);
  const branch = course?.name.match(/^(.*?)\s+-\s+(Şube\s+.+)$/iu);

  return (
    <div className="space-y-4">
      <label className="block text-[13px] font-semibold text-on-surface">
        Ders seçin
        <span className="relative mt-2 block rounded-xl">
          <select
            className="peer absolute inset-0 z-10 h-full w-full cursor-pointer bg-white text-on-surface opacity-0 [color-scheme:light]"
            value={course?.id ?? ""}
            onChange={(event) => {
              userPickedRef.current = true;
              setCourseId(event.target.value);
            }}
          >
            <option value="" disabled className="bg-white text-on-surface-variant">
              Ders seçin
            </option>
            {courses.map((item) => (
              <option key={item.id} value={item.id} className="bg-white text-on-surface">
                {item.code} · {item.name}
                {item.todayScheduleLabel ? ` (Bugün · ${item.todayScheduleLabel})` : ""}
                {item.hasActiveSession ? " · Yoklama açık" : ""}
              </option>
            ))}
          </select>
          <span
            aria-hidden="true"
            className="flex min-h-16 items-center justify-between gap-3 rounded-xl border border-outline bg-surface-container-lowest px-4 py-2.5 text-[15px] font-semibold text-on-surface peer-hover:border-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {course ? `${course.code} · ${branch?.[1] ?? course.name}` : "Ders seçin"}
              {(branch || course?.todayScheduleLabel || course?.hasActiveSession) && (
                <span className="mt-0.5 block text-xs font-normal text-on-surface-variant">
                  {[
                    branch?.[2],
                    course?.todayScheduleLabel ? `Bugün · ${course.todayScheduleLabel}` : undefined,
                    course?.hasActiveSession ? "Yoklama açık" : undefined,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
            </span>
            <MaterialIcon name="expand_more" className="shrink-0 text-xl text-on-surface-variant" />
          </span>
        </span>
      </label>
      {course?.hasActiveSession ? (
        <Link
          href={`/ogretmen/ders/${course.id}/yoklama`}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-[15px] font-semibold text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Yoklamaya dön
          <MaterialIcon name="arrow_forward" className="text-[17px]" />
        </Link>
      ) : course ? (
        <AttendanceStartModal
          key={course.id}
          courseId={course.id}
          courseName={course.name}
          attendanceMode={course.attendanceMode}
          preparatoryDayPlans={course.preparatoryDayPlans}
          totalWeeks={course.totalWeeks}
          weeklySessionCount={course.weeklySessionCount}
          completedSessions={course.completedSessions}
          initialCalendarSlot={course.initialCalendarSlot}
          ydoPhase={course.ydoPhase}
          ydoStartsOn={course.ydoStartsOn}
          ydoEndsOn={course.ydoEndsOn}
          renderTrigger={(onOpen) => <StartAttendanceButton onClick={onOpen} />}
        />
      ) : (
        <StartAttendanceButton />
      )}
    </div>
  );
}
