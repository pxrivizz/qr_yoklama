"use client";

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { AttendanceStartModal } from "@/components/teacher/attendance-start-modal";
import { DeleteCourseButton } from "@/components/teacher/delete-course-button";
import type { PreparatoryDayPlan } from "@/lib/attendance/slot";
import { ydoPhaseLabel } from "@/lib/ydo/absence";

type CourseListItemProps = {
  course: {
    id: string;
    name: string;
    code: string;
    hasActiveSession: boolean;
    attendanceMode: "STANDARD" | "PREPARATORY";
    preparatoryDayPlans: PreparatoryDayPlan[];
    totalWeeks: number;
    weeklySessionCount: number;
    completedSessions: Array<{
      id: string;
      slotType: "WEEKLY" | "CALENDAR_PERIOD";
      weekNumber: number | null;
      sessionIndexInWeek: number | null;
      sessionDate: string | null;
      lessonPeriod: number | null;
      startedAt?: string | null;
    }>;
    academicPeriod?: { name: string } | null;
    ydoPhase?: number | null;
    ydoStartsOn?: Date | null;
    ydoEndsOn?: Date | null;
    allAttendanceSessionCount: number;
    plannedSessionCount: number;
    _count: {
      enrollments: number;
      attendanceSessions: number;
    };
  };
};

export function CourseListItem({ course }: CourseListItemProps) {
  const completed = course._count.attendanceSessions;
  const planned = course.plannedSessionCount;
  const progress = planned > 0 ? Math.min(100, Math.round((completed / planned) * 100)) : 0;

  return (
    <article className="card-hover group flex flex-col gap-4 border-b border-outline-variant px-4 py-4 transition-[background-color,box-shadow,transform] duration-150 last:border-b-0 sm:px-5 sm:py-5 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="code">{course.code}</Badge>
          {course.ydoPhase && (
            <Badge variant="info">
              {course.academicPeriod?.name ? `${course.academicPeriod.name} · ` : ""}
              {ydoPhaseLabel(course.ydoPhase)}
            </Badge>
          )}
          {course.hasActiveSession && (
            <span className="tabular-nums text-xs font-medium text-on-surface-variant">
              Oturum Açık
            </span>
          )}
        </div>
        <h2 className="mt-2 font-h3 text-h3 text-on-surface">{course.name}</h2>
        <div className="mt-2 flex max-w-md items-center gap-3">
          <div
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-outline-variant"
            role="progressbar"
            aria-label={`${course.name} ders ilerlemesi`}
            aria-valuemin={0}
            aria-valuemax={planned}
            aria-valuenow={Math.min(completed, planned)}
          >
            <div className="progress-gradient h-full rounded-full" style={{ width: `${progress}%` }} />
          </div>
          <span className="shrink-0 font-body-md text-body-md tabular-nums text-on-surface-variant">{completed}/{planned} oturum</span>
        </div>
        <p className="mt-1 font-label-sm text-label-sm text-on-surface-variant">{course._count.enrollments} öğrenci kayıtlı</p>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1 sm:gap-2">
        {course.hasActiveSession ? (
          <ButtonLink href={`/ogretmen/ders/${course.id}/yoklama`} variant="primary" size="sm">
            Yoklamaya dön
          </ButtonLink>
        ) : (
          <AttendanceStartModal
            courseId={course.id}
            courseName={course.name}
            attendanceMode={course.attendanceMode}
            preparatoryDayPlans={course.preparatoryDayPlans}
            totalWeeks={course.totalWeeks}
            weeklySessionCount={course.weeklySessionCount}
            completedSessions={course.completedSessions}
            ydoPhase={course.ydoPhase}
            ydoStartsOn={course.ydoStartsOn}
            ydoEndsOn={course.ydoEndsOn}
            renderTrigger={(onOpen) => (
              <Button type="button" size="sm" onClick={onOpen}>
                Yoklama başlat
              </Button>
            )}
          />
        )}
        <ButtonLink href={`/ogretmen/ders/${course.id}/ogrenciler`} variant="secondary" size="sm">
          Öğrenci listesi
        </ButtonLink>
        <ButtonLink href={`/ogretmen/ders/${course.id}/rapor`} variant="secondary" size="sm">
          {course.ydoPhase ? "Devamsızlık" : "Yoklama geçmişi"}
        </ButtonLink>
        <Link
          href={`/ogretmen/ders/${course.id}/manuel`}
          className="rounded-lg px-3 py-2 font-label-sm text-label-sm text-on-surface-variant transition-[background-color,color,box-shadow] duration-150 hover:bg-surface-container hover:text-on-surface hover:shadow-sm"
        >
          Manuel yoklama
        </Link>
        <Link
          href={`/ogretmen/ders/${course.id}`}
          className="rounded-lg px-3 py-2 font-label-sm text-label-sm text-on-surface-variant transition-[background-color,color,box-shadow] duration-150 hover:bg-surface-container hover:text-on-surface hover:shadow-sm"
        >
          Ayarlar
        </Link>
        <DeleteCourseButton
          courseId={course.id}
          courseCode={course.code}
          courseName={course.name}
          attendanceSessionCount={course.allAttendanceSessionCount}
          enrollmentCount={course._count.enrollments}
        />
      </div>
    </article>
  );
}
