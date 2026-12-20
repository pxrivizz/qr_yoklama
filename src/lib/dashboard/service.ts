import "server-only";

import { calculatePlannedSessionCount } from "@/lib/attendance/schedule";
import {
  formatScheduleTimeRange,
  lessonCountForDate,
  parseSessionDate,
  sessionDateKey,
  todayInIstanbul,
  weekdayForSessionDate,
} from "@/lib/attendance/slot";
import type { AttendanceStatus } from "@/generated/prisma/enums";
import { summarizeEnrollmentAttendance } from "@/lib/attendance/enrollment-summary";
import { courseAccessWhere } from "@/lib/courses/permissions";
import { prisma } from "@/lib/db";
import { currentYdoEnrollmentWhere, getLatestYdoPhases, isCurrentYdoCourse, resolveYdoCarry, ydoEnrollmentFields } from "@/lib/ydo/service";

/** Öğretmenin yoklama yönetebildiği derslerin bulunduğu akademik dönemler. */
export async function listTeacherCoursePeriodIds(teacherId: string): Promise<Set<string>> {
  const groups = await prisma.course.groupBy({
    by: ["academicPeriodId"],
    where: courseAccessWhere(teacherId, "ATTENDANCE_MANAGE"),
  });
  return new Set(groups.flatMap(({ academicPeriodId }) => (academicPeriodId ? [academicPeriodId] : [])));
}

export type AtRiskStudent = {
  enrollmentId: string;
  fullName: string;
  courseId: string;
  courseCode: string;
  branchCode: string | null;
  absentCount: number;
  limit: number;
  /** Sınır doldu veya aşıldı; değilse son 1 hakkı kaldı. */
  isFailed: boolean;
};

export async function getTeacherDashboardData(
  teacherId: string,
  now = new Date(),
  academicPeriodId?: string,
) {
  const today = todayInIstanbul(now);
  const todayWeekday = weekdayForSessionDate(today);
  const courses = await prisma.course.findMany({
    where: {
      ...courseAccessWhere(teacherId, "ATTENDANCE_MANAGE"),
      ...(academicPeriodId ? { academicPeriodId } : {}),
    },
    orderBy: [{ name: "asc" }, { code: "asc" }],
    select: {
      id: true,
      name: true,
      code: true,
      branchCode: true,
      weeklySessionCount: true,
      totalWeeks: true,
      attendanceMode: true,
      ydoPhase: true,
      academicPeriodId: true,
      preparatoryDayPlans: {
        orderBy: { weekday: "asc" },
        select: { weekday: true, lessonCount: true },
      },
      scheduleSlots: {
        orderBy: [{ weekday: "asc" }, { startTime: "asc" }],
        select: { weekday: true, startTime: true, endTime: true },
      },
      mandatoryAlertLimit: true,
      enrollments: {
        where: { archivedAt: null, isMandatory: true, ...currentYdoEnrollmentWhere },
        select: { id: true, fullNameOnList: true, ...ydoEnrollmentFields },
      },
      attendanceSessions: {
        where: { status: { in: ["ACTIVE", "CLOSED"] } },
        select: {
          id: true,
          slotType: true,
          weekNumber: true,
          sessionIndexInWeek: true,
          sessionDate: true,
          lessonPeriod: true,
          startedAt: true,
          status: true,
          attendanceRecords: {
            select: { status: true, enrollmentId: true },
          },
        },
      },
    },
  });

  // Dönemde 2. shuffle listesi açıldıysa 1. shuffle dersleri plandan ve risk kartından düşer.
  const latestYdoPhases = await getLatestYdoPhases(courses.map((course) => course.academicPeriodId));
  const getCarry = await resolveYdoCarry(prisma, courses.flatMap((course) => course.enrollments));
  let alertStudentCount = 0;
  const atRiskStudents: AtRiskStudent[] = [];
  const summaries = courses.map((course) => {
    const closed = course.attendanceSessions.filter((session) => session.status === "CLOSED");
    const active = course.attendanceSessions.find((session) => session.status === "ACTIVE");

    if (course.mandatoryAlertLimit && course.mandatoryAlertLimit > 0 && isCurrentYdoCourse(course, latestYdoPhases)) {
      const statusesByEnrollment = new Map<string, AttendanceStatus[]>();
      for (const session of closed) {
        for (const record of session.attendanceRecords) {
          const statuses = statusesByEnrollment.get(record.enrollmentId) ?? [];
          statuses.push(record.status);
          statusesByEnrollment.set(record.enrollmentId, statuses);
        }
      }
      const limit = course.mandatoryAlertLimit;
      for (const enrollment of course.enrollments) {
        // Ders öğrenci listesindeki "Riskli" filtresiyle aynı ölçü: sınır doldu ya da son 1 hak.
        const { absentCount: total, isFailed, isNearLimit } = summarizeEnrollmentAttendance({
          closedSessionCount: closed.length,
          statuses: statusesByEnrollment.get(enrollment.id) ?? [],
          isMandatory: true,
          limit,
          ydo: { ...enrollment, ydoCarriedHours: getCarry(enrollment) },
        });
        if (isFailed) alertStudentCount += 1;
        if (isFailed || isNearLimit) {
          atRiskStudents.push({
            enrollmentId: enrollment.id,
            fullName: enrollment.fullNameOnList,
            courseId: course.id,
            courseCode: course.code,
            branchCode: course.branchCode || null,
            absentCount: total,
            limit,
            isFailed,
          });
        }
      }
    }

    return {
      id: course.id,
      name: course.name,
      code: course.code,
      attendanceMode: course.attendanceMode,
      ydoPhase: course.ydoPhase,
      isCurrentYdo: isCurrentYdoCourse(course, latestYdoPhases),
      preparatoryDayPlans: course.preparatoryDayPlans,
      scheduleSlots: course.scheduleSlots ?? [],
      totalWeeks: course.totalWeeks,
      weeklySessionCount: course.weeklySessionCount,
      active: active ? { startedAt: active.startedAt } : null,
      completedSessions: closed.map((session) => ({
        id: session.id,
        slotType: session.slotType,
        weekNumber: session.weekNumber,
        sessionIndexInWeek: session.sessionIndexInWeek,
        sessionDate: session.sessionDate ? sessionDateKey(session.sessionDate) : null,
        lessonPeriod: session.lessonPeriod,
        startedAt: session.startedAt ? session.startedAt.toISOString() : null,
      })),
    };
  });

  const activeCourses = summaries.flatMap(({ id, name, code, active }) =>
    active ? [{ id, name, code, startedAt: active.startedAt }] : [],
  ).sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());

  const hasSchedule = summaries.some((course) =>
    course.attendanceMode === "PREPARATORY"
      ? course.preparatoryDayPlans.some((plan) => plan.lessonCount > 0)
      : course.scheduleSlots.length > 0,
  );

  const todayPreparatoryCourses = summaries
    .filter((course) => course.attendanceMode === "PREPARATORY")
    .flatMap((course) => {
      if (!course.isCurrentYdo) return [];
      const lessonCount = lessonCountForDate(course.preparatoryDayPlans, today);
      if (lessonCount === 0) return [];

      const completedPeriods = new Set(
        course.completedSessions
          .filter((session) => session.slotType === "CALENDAR_PERIOD" && session.sessionDate === today)
          .map((session) => session.lessonPeriod),
      );
      const nextPeriod = Array.from({ length: lessonCount }, (_, index) => index + 1)
        .find((period) => !completedPeriods.has(period));

      return [{
        ...course,
        lessonCount,
        nextPeriod,
        scheduleLabel: `${lessonCount} ders saati`,
        sortTime: "99:99",
        canStartToday: !course.active && Boolean(nextPeriod),
      }];
    });

  const todayStandardCourses = summaries
    .filter((course) => course.attendanceMode === "STANDARD")
    .flatMap((course) => {
      const daySlots = course.scheduleSlots.filter((slot) => slot.weekday === todayWeekday);
      if (daySlots.length === 0) return [];

      const plannedTotal = calculatePlannedSessionCount(course.weeklySessionCount, course.totalWeeks);
      const hasRemaining = course.completedSessions.length < plannedTotal;
      const scheduleLabel = daySlots
        .map((slot) => formatScheduleTimeRange(slot.startTime, slot.endTime))
        .join(", ");

      return [{
        ...course,
        lessonCount: daySlots.length,
        nextPeriod: undefined as number | undefined,
        scheduleLabel,
        sortTime: daySlots[0]?.startTime ?? "99:99",
        canStartToday: !course.active && hasRemaining,
      }];
    });

  const todayCourses = [...todayStandardCourses, ...todayPreparatoryCourses]
    .sort((a, b) => a.sortTime.localeCompare(b.sortTime) || a.name.localeCompare(b.name, "tr-TR"));

  let upcoming: {
    date: string;
    courses: { id: string; name: string; code: string; lessonCount: number; scheduleLabel: string }[];
  } | null = null;
  const nextDate = parseSessionDate(today);
  for (let offset = 1; hasSchedule && offset <= 7; offset++) {
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    const date = sessionDateKey(nextDate);
    const weekday = weekdayForSessionDate(nextDate);
    const scheduled = summaries
      .flatMap((course) => {
        if (course.attendanceMode === "PREPARATORY") {
          if (!course.isCurrentYdo) return [];
          const lessonCount = lessonCountForDate(course.preparatoryDayPlans, date);
          return lessonCount > 0
            ? [{
                id: course.id,
                name: course.name,
                code: course.code,
                lessonCount,
                scheduleLabel: `${lessonCount} ders saati`,
                sortTime: "99:99",
              }]
            : [];
        }
        const daySlots = course.scheduleSlots.filter((slot) => slot.weekday === weekday);
        if (daySlots.length === 0) return [];
        return [{
          id: course.id,
          name: course.name,
          code: course.code,
          lessonCount: daySlots.length,
          scheduleLabel: daySlots
            .map((slot) => formatScheduleTimeRange(slot.startTime, slot.endTime))
            .join(", "),
          sortTime: daySlots[0]?.startTime ?? "99:99",
        }];
      })
      .sort((a, b) => a.sortTime.localeCompare(b.sortTime) || a.name.localeCompare(b.name, "tr-TR"));

    if (scheduled.length > 0) {
      upcoming = {
        date,
        courses: scheduled.map((item) => ({
          id: item.id,
          name: item.name,
          code: item.code,
          lessonCount: item.lessonCount,
          scheduleLabel: item.scheduleLabel,
        })),
      };
      break;
    }
  }

  const standardCourses = summaries.filter((course) =>
    course.attendanceMode === "STANDARD" &&
    !course.active &&
    course.completedSessions.length < calculatePlannedSessionCount(course.weeklySessionCount, course.totalWeeks),
  );

  return {
    today,
    activeCourses,
    todayCourses,
    upcoming,
    standardCourses,
    allCourses: summaries.map(({ active, ...course }) => ({ ...course, hasActiveSession: Boolean(active) })),
    alertStudentCount,
    atRiskStudents: atRiskStudents.sort((a, b) =>
      Number(b.isFailed) - Number(a.isFailed) ||
      (a.limit - a.absentCount) - (b.limit - b.absentCount) ||
      a.fullName.localeCompare(b.fullName, "tr-TR"),
    ),
    hasCourses: courses.length > 0,
    hasSchedule,
  };
}
