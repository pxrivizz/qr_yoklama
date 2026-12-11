import "server-only";

import { calculatePlannedSessionCount } from "@/lib/attendance/schedule";
import {
  lessonCountForDate,
  parseSessionDate,
  sessionDateKey,
  todayInIstanbul,
} from "@/lib/attendance/slot";
import { absenceContribution } from "@/lib/attendance/status";
import { courseAccessWhere } from "@/lib/courses/permissions";
import { prisma } from "@/lib/db";

export async function getTeacherDashboardData(
  teacherId: string,
  now = new Date(),
  academicPeriodId?: string,
) {
  const today = todayInIstanbul(now);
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
      weeklySessionCount: true,
      totalWeeks: true,
      attendanceMode: true,
      preparatoryDayPlans: {
        orderBy: { weekday: "asc" },
        select: { weekday: true, lessonCount: true },
      },
      mandatoryAlertLimit: true,
      enrollments: {
        where: { archivedAt: null, isMandatory: true },
        select: { id: true },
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

  let alertStudentCount = 0;
  const summaries = courses.map((course) => {
    const closed = course.attendanceSessions.filter((session) => session.status === "CLOSED");
    const active = course.attendanceSessions.find((session) => session.status === "ACTIVE");

    if (course.mandatoryAlertLimit && course.mandatoryAlertLimit > 0) {
      const nonAbsentByEnrollment = new Map<string, number>();
      for (const session of closed) {
        for (const record of session.attendanceRecords) {
          if (absenceContribution(record.status) === 0) {
            const count = nonAbsentByEnrollment.get(record.enrollmentId) ?? 0;
            nonAbsentByEnrollment.set(record.enrollmentId, count + 1);
          }
        }
      }
      const limit = course.mandatoryAlertLimit;
      alertStudentCount += course.enrollments.filter((enrollment) => {
        const count = closed.length - (nonAbsentByEnrollment.get(enrollment.id) ?? 0);
        return count >= limit;
      }).length;
    }

    return {
      id: course.id,
      name: course.name,
      code: course.code,
      attendanceMode: course.attendanceMode,
      preparatoryDayPlans: course.preparatoryDayPlans,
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
      })),
    };
  });

  const activeCourses = summaries.flatMap(({ id, name, code, active }) =>
    active ? [{ id, name, code, startedAt: active.startedAt }] : [],
  ).sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());

  const preparatoryCourses = summaries.filter((course) => course.attendanceMode === "PREPARATORY");
  const todayCourses = preparatoryCourses.flatMap((course) => {
    const lessonCount = lessonCountForDate(course.preparatoryDayPlans, today);
    if (lessonCount === 0) return [];

    const completedPeriods = new Set(course.completedSessions
      .filter((session) => session.slotType === "CALENDAR_PERIOD" && session.sessionDate === today)
      .map((session) => session.lessonPeriod));
    const nextPeriod = Array.from({ length: lessonCount }, (_, index) => index + 1)
      .find((period) => !completedPeriods.has(period));

    return [{ ...course, lessonCount, nextPeriod }];
  });

  let upcoming: { date: string; courses: { id: string; name: string; code: string; lessonCount: number }[] } | null = null;
  const nextDate = parseSessionDate(today);
  for (let offset = 1; preparatoryCourses.length > 0 && offset <= 7; offset++) {
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    const date = sessionDateKey(nextDate);
    const scheduled = preparatoryCourses.flatMap(({ id, name, code, preparatoryDayPlans }) => {
      const lessonCount = lessonCountForDate(preparatoryDayPlans, date);
      return lessonCount > 0 ? [{ id, name, code, lessonCount }] : [];
    });
    if (scheduled.length > 0) {
      upcoming = { date, courses: scheduled };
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
    alertStudentCount,
    hasCourses: courses.length > 0,
  };
}
