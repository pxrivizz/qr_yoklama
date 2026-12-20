import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/http/api-error";
import type { RequestContext } from "@/lib/http/request-context";
import { calculatePlannedSessionCount } from "@/lib/attendance/schedule";
import { sessionDateKey, weekdayForSessionDate } from "@/lib/attendance/slot";
import { DEFAULT_ATTENDANCE_POLICY, type AttendancePolicy } from "@/lib/attendance/policy";
import type { ParsedEnrollmentRow } from "@/lib/enrollments/excel-parser";
import { importEnrollments } from "@/lib/enrollments/service";
import { courseAccessWhere } from "@/lib/courses/permissions";
import {
  closeEarlierYdoBlocks,
  getYdoBlockFields,
  lockYdoPeriod,
  resolveYdoPeriod,
} from "@/lib/ydo/service";

import { courseNameWithoutBranch, importedCourseName } from "./imported-course-name";
import { ydoBlockWeeks } from "@/lib/ydo/absence";
import type { CreateCourseInput, UpdateCourseInput } from "./schema";

const courseSelect = {
  id: true,
  name: true,
  code: true,
  branchCode: true,
  schoolLat: true,
  schoolLng: true,
  allowedRadiusMeters: true,
  allowedIpRanges: true,
  weeklySessionCount: true,
  totalWeeks: true,
  attendanceMode: true,
  academicPeriodId: true,
  academicPeriod: {
    select: { id: true, name: true, startsOn: true, endsOn: true },
  },
  ydoPhase: true,
  ydoStartsOn: true,
  ydoEndsOn: true,
  mandatoryAlertLimit: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: {
      enrollments: { where: { archivedAt: null } },
      attendanceSessions: { where: { status: "CLOSED" as const } },
    },
  },
  attendanceSessions: {
    select: {
      id: true,
      status: true,
      startedAt: true,
      weekNumber: true,
      sessionIndexInWeek: true,
      sessionDate: true,
      lessonPeriod: true,
      slotType: true,
    },
  },
  preparatoryDayPlans: {
    orderBy: { weekday: "asc" as const },
    select: { weekday: true, lessonCount: true },
  },
  scheduleSlots: {
    orderBy: [{ weekday: "asc" }, { startTime: "asc" }],
    select: { weekday: true, startTime: true, endTime: true },
  },
  attendancePolicy: {
    select: {
      photoMode: true,
      networkMode: true,
      locationMode: true,
      deviceMode: true,
      maxLocationAccuracyMeters: true,
      lateAfterMinutes: true,
    },
  },
  members: {
    orderBy: { createdAt: "asc" },
    select: {
      role: true,
      user: { select: { id: true, name: true, email: true } },
    },
  },
} satisfies Prisma.CourseSelect;

function serializeCourse(course: Awaited<ReturnType<typeof findOwnedCourse>>) {
  if (!course) return null;

  return {
    ...course,
    plannedSessionCount: calculatePlannedSessionCount(
      course.weeklySessionCount,
      course.totalWeeks,
    ),
    allAttendanceSessionCount: course.attendanceSessions.length,
    hasActiveSession: course.attendanceSessions.some((session) => session.status === "ACTIVE"),
    completedSessions: course.attendanceSessions
      .filter((session) => session.status === "CLOSED")
      .map((session) => ({
        id: session.id,
        slotType: session.slotType,
        weekNumber: session.weekNumber,
        sessionIndexInWeek: session.sessionIndexInWeek,
        sessionDate: session.sessionDate ? sessionDateKey(session.sessionDate) : null,
        lessonPeriod: session.lessonPeriod,
        startedAt: session.startedAt.toISOString(),
      })),
    preparatoryDayPlans: course.preparatoryDayPlans,
    scheduleSlots: course.scheduleSlots,
    attendancePolicy: course.attendancePolicy ?? DEFAULT_ATTENDANCE_POLICY,
    members: course.members,
    attendanceSessions: undefined,
  };
}

function auditSnapshot(course: {
  id: string;
  name: string;
  code: string;
  branchCode: string;
  schoolLat: number;
  schoolLng: number;
  allowedRadiusMeters: number;
  allowedIpRanges: string[];
  weeklySessionCount: number;
  totalWeeks: number;
  attendanceMode: "STANDARD" | "PREPARATORY";
  mandatoryAlertLimit: number | null;
}) {
  return {
    id: course.id,
    name: course.name,
    code: course.code,
    branchCode: course.branchCode,
    schoolLat: course.schoolLat,
    schoolLng: course.schoolLng,
    allowedRadiusMeters: course.allowedRadiusMeters,
    allowedIpRanges: course.allowedIpRanges,
    weeklySessionCount: course.weeklySessionCount,
    totalWeeks: course.totalWeeks,
    attendanceMode: course.attendanceMode,
    mandatoryAlertLimit: course.mandatoryAlertLimit,
  };
}

async function findOwnedCourse(teacherId: string, courseId: string) {
  return prisma.course.findFirst({
    where: { id: courseId, ...courseAccessWhere(teacherId, "COURSE_VIEW") },
    select: courseSelect,
  });
}

export async function listTeacherCourses(teacherId: string) {
  const courses = await prisma.course.findMany({
    where: courseAccessWhere(teacherId, "COURSE_VIEW"),
    orderBy: { createdAt: "desc" },
    select: courseSelect,
  });

  return courses.map((course) => serializeCourse(course));
}

export async function getTeacherCourse(teacherId: string, courseId: string) {
  const course = await findOwnedCourse(teacherId, courseId);
  if (!course) {
    throw new ApiError(404, "COURSE_NOT_FOUND", "Ders bulunamadı.");
  }

  return serializeCourse(course)!;
}

export async function createTeacherCourse(
  teacherId: string,
  input: CreateCourseInput,
  context: RequestContext,
  enrollments?: ParsedEnrollmentRow[],
) {
  const { preparatoryDayPlans, scheduleSlots, attendancePolicy, ydo, ...courseInput } = input;
  if (input.attendanceMode === "PREPARATORY" && !ydo) {
    throw new ApiError(422, "YDO_BLOCK_REQUIRED", "Hazırlık dersi için shuffle bilgilerini girin.");
  }
  const normalizedScheduleSlots =
    input.attendanceMode === "STANDARD"
      ? (scheduleSlots ?? []).map((slot) => ({
          weekday: slot.weekday,
          startTime: slot.startTime,
          endTime: slot.endTime ?? null,
        }))
      : [];
  const derivedWeeklySessionCount = input.attendanceMode === "PREPARATORY"
    ? preparatoryDayPlans.reduce((total, plan) => total + plan.lessonCount, 0)
    : input.weeklySessionCount;
  const effectiveAttendancePolicy: AttendancePolicy = attendancePolicy ?? {
    ...DEFAULT_ATTENDANCE_POLICY,
    networkMode: courseInput.allowedIpRanges.length > 0 ? "REQUIRED" : "DISABLED",
  };
  const course = await prisma.$transaction(async (tx) => {
    const activePeriod = await tx.academicPeriod.findFirst({
      where: { isActive: true },
      select: { id: true },
    });
    let ydoData:
      | { academicPeriodId: string; ydoPhase: number; ydoStartsOn: Date; ydoEndsOn: Date }
      | undefined;
    if (ydo) {
      const period = await resolveYdoPeriod(tx, activePeriod?.id);
      await lockYdoPeriod(tx, period.id);
      const block = await getYdoBlockFields(tx, ydo, period.id);
      await closeEarlierYdoBlocks(tx, block);
      ydoData = {
        academicPeriodId: block.academicPeriodId,
        ydoPhase: block.ydoPhase,
        ydoStartsOn: block.ydoStartsOn,
        ydoEndsOn: block.ydoEndsOn,
      };
    }
    const created = await tx.course.create({
      data: {
        ...courseInput,
        ...ydoData,
        totalWeeks: ydoData ? ydoBlockWeeks(ydoData.ydoStartsOn, ydoData.ydoEndsOn) : courseInput.totalWeeks,
        name: courseInput.branchCode
          ? (importedCourseName(courseNameWithoutBranch(courseInput.name), courseInput.branchCode) ?? courseInput.name)
          : courseInput.name,
        weeklySessionCount: derivedWeeklySessionCount,
        preparatoryDayPlans: input.attendanceMode === "PREPARATORY"
          ? { create: preparatoryDayPlans }
          : undefined,
        scheduleSlots: normalizedScheduleSlots.length > 0
          ? { create: normalizedScheduleSlots }
          : undefined,
        mandatoryAlertLimit: input.mandatoryAlertLimit ?? null,
        teacherId,
        academicPeriodId: ydoData?.academicPeriodId ?? activePeriod?.id,
        members: { create: { userId: teacherId, role: "OWNER" } },
        attendancePolicy: { create: effectiveAttendancePolicy },
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: teacherId,
        action: "COURSE_CREATED",
        entityType: "Course",
        entityId: created.id,
        after: auditSnapshot(created),
        ...context,
      },
    });

    if (enrollments) await importEnrollments(teacherId, created.id, enrollments, context, tx);
    return created;
  }, { timeout: enrollments ? 20_000 : 5_000 });

  return getTeacherCourse(teacherId, course.id);
}

export async function updateTeacherCourse(
  teacherId: string,
  courseId: string,
  input: UpdateCourseInput,
  context: RequestContext,
) {
  await prisma.$transaction(async (tx) => {
    const current = await tx.course.findFirst({
      where: { id: courseId, ...courseAccessWhere(teacherId, "COURSE_MANAGE") },
      include: {
        _count: { select: { attendanceSessions: true } },
        preparatoryDayPlans: { select: { weekday: true, lessonCount: true } },
      },
    });
    if (!current) {
      throw new ApiError(404, "COURSE_NOT_FOUND", "Ders bulunamadı.");
    }

    const nextAttendanceMode = input.attendanceMode ?? current.attendanceMode;
    if (current.ydoPhase && (input.ydo || nextAttendanceMode !== "PREPARATORY")) {
      throw new ApiError(409, "YDO_BLOCK_LOCKED", "YDO shuffle bağlantısı değiştirilemez.");
    }
    if (input.ydo && nextAttendanceMode !== "PREPARATORY") {
      throw new ApiError(422, "YDO_REQUIRES_PREPARATORY", "YDO shuffle listesi yalnızca hazırlık derslerinde seçilebilir.");
    }
    let ydoUpdate:
      | { academicPeriodId: string; ydoPhase: number; ydoStartsOn: Date; ydoEndsOn: Date }
      | undefined;
    if (input.ydo) {
      const period = await resolveYdoPeriod(tx, current.academicPeriodId);
      await lockYdoPeriod(tx, period.id);
      const block = await getYdoBlockFields(tx, input.ydo, period.id);
      await closeEarlierYdoBlocks(tx, block);
      ydoUpdate = {
        academicPeriodId: block.academicPeriodId,
        ydoPhase: block.ydoPhase,
        ydoStartsOn: block.ydoStartsOn,
        ydoEndsOn: block.ydoEndsOn,
      };
    }
    const nextPlans = input.preparatoryDayPlans ?? current.preparatoryDayPlans;
    if (nextAttendanceMode === "PREPARATORY" && nextPlans.length !== 5) {
      throw new ApiError(
        400,
        "PREPARATORY_DAY_PLANS_REQUIRED",
        "Hazırlık sınıfı için hafta içindeki her güne ait ders sayısını belirleyin.",
      );
    }
    const nextWeeklySessionCount = nextAttendanceMode === "PREPARATORY"
      ? nextPlans.reduce((total, plan) => total + plan.lessonCount, 0)
      : input.weeklySessionCount ?? current.weeklySessionCount;

    if (
      input.attendanceMode !== undefined &&
      input.attendanceMode !== current.attendanceMode &&
      current._count.attendanceSessions > 0
    ) {
      throw new ApiError(
        409,
        "COURSE_ATTENDANCE_MODE_LOCKED",
        "Yoklama geçmişi bulunan bir dersin sınıf türü değiştirilemez.",
      );
    }
    if (nextAttendanceMode === "PREPARATORY") {
      const preparatorySessions = await tx.attendanceSession.findMany({
        where: { courseId, slotType: "CALENDAR_PERIOD" },
        select: { sessionDate: true, lessonPeriod: true },
      });
      const planByWeekday = new Map(nextPlans.map((plan) => [plan.weekday, plan.lessonCount]));
      const outOfRangeSession = preparatorySessions.find((session) =>
        session.sessionDate && session.lessonPeriod &&
        session.lessonPeriod > (planByWeekday.get(weekdayForSessionDate(session.sessionDate)) ?? 0),
      );
      if (outOfRangeSession) {
        throw new ApiError(
          409,
          "PREPARATORY_DAY_PLAN_TOO_LOW",
          "Günlük ders sayısı, o güne ait geçmiş yoklamalarda kullanılan ders sırasından küçük olamaz.",
        );
      }
    }

    const courseUpdate = { ...input };
    if (input.branchCode !== undefined || (input.name !== undefined && current.branchCode)) {
      const branchCode = input.branchCode ?? current.branchCode;
      const name = input.name ?? current.name;
      courseUpdate.name = importedCourseName(courseNameWithoutBranch(name), branchCode) ?? name;
    }
    delete courseUpdate.preparatoryDayPlans;
    delete courseUpdate.scheduleSlots;
    delete courseUpdate.attendancePolicy;
    delete courseUpdate.ydo;
    const normalizedUpdateSlots =
      nextAttendanceMode === "STANDARD" && input.scheduleSlots !== undefined
        ? input.scheduleSlots.map((slot) => ({
            weekday: slot.weekday,
            startTime: slot.startTime,
            endTime: slot.endTime ?? null,
          }))
        : undefined;
    const updated = await tx.course.update({
      where: { id: courseId },
      data: {
        ...courseUpdate,
        ...ydoUpdate,
        weeklySessionCount: nextWeeklySessionCount,
        preparatoryDayPlans: nextAttendanceMode === "PREPARATORY"
          ? {
              deleteMany: {},
              create: nextPlans,
            }
          : { deleteMany: {} },
        scheduleSlots: nextAttendanceMode === "PREPARATORY"
          ? { deleteMany: {} }
          : normalizedUpdateSlots !== undefined
            ? { deleteMany: {}, create: normalizedUpdateSlots }
            : undefined,
        attendancePolicy: input.attendancePolicy
          ? { upsert: { create: input.attendancePolicy, update: input.attendancePolicy } }
          : undefined,
      },
    });

    const activeSessionSettings = {
      ...(input.schoolLat !== undefined ? { schoolLat: input.schoolLat } : {}),
      ...(input.schoolLng !== undefined ? { schoolLng: input.schoolLng } : {}),
      ...(input.allowedRadiusMeters !== undefined
        ? { allowedRadiusMeters: input.allowedRadiusMeters }
        : {}),
      ...(input.allowedIpRanges !== undefined
        ? { allowedIpRanges: input.allowedIpRanges }
        : {}),
      ...(input.attendancePolicy !== undefined
        ? { policySnapshot: input.attendancePolicy }
        : {}),
    };

    if (Object.keys(activeSessionSettings).length > 0) {
      await tx.attendanceSession.updateMany({
        where: { courseId, status: "ACTIVE" },
        data: activeSessionSettings,
      });
    }

    await tx.auditLog.create({
      data: {
        actorId: teacherId,
        action: "COURSE_UPDATED",
        entityType: "Course",
        entityId: courseId,
        before: auditSnapshot(current),
        after: auditSnapshot(updated),
        ...context,
      },
    });
  });

  return getTeacherCourse(teacherId, courseId);
}

export async function deleteTeacherCourse(
  teacherId: string,
  courseId: string,
  context: RequestContext,
) {
  await prisma.$transaction(async (tx) => {
    const current = await tx.course.findFirst({
      where: { id: courseId, ...courseAccessWhere(teacherId, "COURSE_MANAGE") },
      include: {
        _count: { select: { attendanceSessions: true, enrollments: true } },
      },
    });
    if (!current) {
      throw new ApiError(404, "COURSE_NOT_FOUND", "Ders bulunamadı.");
    }

    const activeSession = await tx.attendanceSession.findFirst({
      where: { courseId, status: "ACTIVE" },
      select: { id: true },
    });
    if (activeSession) {
      throw new ApiError(409, "COURSE_HAS_ACTIVE_SESSION", "Dersi arşivlemeden önce aktif yoklamayı kapatın.");
    }

    await tx.auditLog.create({
      data: {
        actorId: teacherId,
        action: "COURSE_ARCHIVED",
        entityType: "Course",
        entityId: courseId,
        before: {
          ...auditSnapshot(current),
          deletedAttendanceSessionCount: current._count.attendanceSessions,
          deletedEnrollmentCount: current._count.enrollments,
          archived: true,
        },
        ...context,
      },
    });
    await tx.course.update({ where: { id: courseId }, data: { archivedAt: new Date() } });
  });
}
