import "server-only";

import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/http/api-error";
import { courseAccessWhere } from "@/lib/courses/permissions";
import { ydoWeekNumber } from "@/lib/ydo/absence";
import { resolveYdoCarry, ydoCourseRange, ydoEnrollmentFields } from "@/lib/ydo/service";

import { buildStudentAttendanceRows } from "./report";

export async function getCourseAttendanceReport(teacherId: string, courseId: string) {
  const course = await prisma.course.findFirst({
    where: { id: courseId, ...courseAccessWhere(teacherId, "REPORT_VIEW") },
    select: {
      id: true,
      name: true,
      code: true,
      mandatoryAlertLimit: true,
      academicPeriod: { select: { name: true, startsOn: true, endsOn: true } },
      ydoPhase: true,
      enrollments: {
        where: { archivedAt: null },
        orderBy: [{ fullNameOnList: "asc" }],
        select: {
          id: true,
          ...ydoEnrollmentFields,
          fullNameOnList: true,
          schoolNumberOnList: true,
          isMandatory: true,
          matchedUser: {
            select: { image: true },
          },
        },
      },
      attendanceSessions: {
        where: { status: "CLOSED" },
        orderBy: [{ startedAt: "asc" }],
        select: {
          id: true,
          slotType: true,
          weekNumber: true,
          sessionIndexInWeek: true,
          sessionDate: true,
          lessonPeriod: true,
          startedAt: true,
          createdBy: true,
          attendanceRecords: {
            select: {
              enrollmentId: true,
              status: true,
              recordedAt: true,
              ipAddress: true,
              deviceFingerprintHash: true,
            },
          },
        },
      },
    },
  });
  if (!course) {
    throw new ApiError(404, "COURSE_NOT_FOUND", "Ders bulunamadı.");
  }

  const getCarry = await resolveYdoCarry(prisma, course.enrollments);
  const ydoRange = ydoCourseRange(course);
  const rows = buildStudentAttendanceRows(
    course.attendanceSessions.map(({ attendanceRecords, ...attendanceSession }) => ({
      ...attendanceSession,
      records: attendanceRecords,
    })),
    course.enrollments.map((enrollment) => ({ ...enrollment, ydoCarriedHours: getCarry(enrollment) })),
    course.mandatoryAlertLimit,
  );

  return {
    course: {
      id: course.id,
      name: course.name,
      code: course.code,
      mandatoryAlertLimit: course.mandatoryAlertLimit,
      ydoPhase: course.ydoPhase,
      academicPeriodName: course.academicPeriod?.name ?? null,
    },
    sessions: course.attendanceSessions.map(({ attendanceRecords, ...session }) => ({
      ...session,
      weekNumber:
        course.ydoPhase && ydoRange && session.sessionDate
          ? ydoWeekNumber(course.ydoPhase, ydoRange.ydoStartsOn, session.sessionDate)
          : session.weekNumber,
      recordedCount: attendanceRecords.length,
    })),
    rows,
    summary: {
      sessionCount: course.attendanceSessions.length,
      studentCount: course.enrollments.length,
      alertCount: rows.filter((row) => row.alert).length,
      averageAttendanceRate:
        rows.length === 0
          ? 0
          : Math.round(rows.reduce((total, row) => total + row.attendanceRate, 0) / rows.length),
    },
  };
}

export type CourseAttendanceReport = Awaited<ReturnType<typeof getCourseAttendanceReport>>;
