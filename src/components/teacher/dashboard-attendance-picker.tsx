"use client";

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
};

/** Ders saati gelen dersi seçmek için kontrol aralığı. */
const AUTO_SELECT_INTERVAL_MS = 30_000;

function StartAttendanceButton({ onClick }: { onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="flex min-h-12 w-full items-center justify-center rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition-colors enabled:cursor-pointer enabled:hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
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
      <label className="block text-sm font-semibold text-white">
        Ders seçin
        <span className="relative mt-2 block rounded-xl">
          <select
            className="peer absolute inset-0 z-10 h-full w-full cursor-pointer bg-white text-slate-900 opacity-0 [color-scheme:light]"
            value={course?.id ?? ""}
            onChange={(event) => {
              userPickedRef.current = true;
              setCourseId(event.target.value);
            }}
          >
            <option value="" disabled className="bg-white text-slate-500">
              Ders seçin
            </option>
            {courses.map((item) => (
              <option key={item.id} value={item.id} className="bg-white text-slate-900">
                {item.code} · {item.name}
                {item.todayScheduleLabel ? ` (Bugün · ${item.todayScheduleLabel})` : ""}
              </option>
            ))}
          </select>
          <span
            aria-hidden="true"
            className="flex min-h-16 items-center justify-between gap-3 rounded-xl border border-white/30 bg-black/25 px-4 py-2.5 text-white peer-hover:border-white/60 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-slate-300"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {course ? `${course.code} · ${branch?.[1] ?? course.name}` : "Ders seçin"}
              {(branch || course?.todayScheduleLabel) && (
                <span className="mt-0.5 block text-xs font-normal text-white/75">
                  {[branch?.[2], course?.todayScheduleLabel ? `Bugün · ${course.todayScheduleLabel}` : undefined]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
            </span>
            <MaterialIcon name="expand_more" className="shrink-0 text-xl text-white/85" />
          </span>
        </span>
      </label>
      {course ? (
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
          renderTrigger={(onOpen) => <StartAttendanceButton onClick={onOpen} />}
        />
      ) : (
        <StartAttendanceButton />
      )}
    </div>
  );
}
