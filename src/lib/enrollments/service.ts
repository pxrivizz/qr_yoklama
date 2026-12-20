import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/http/api-error";
import type { RequestContext } from "@/lib/http/request-context";
import { calculateAbsenceLimitStatus } from "@/lib/attendance/absence-limit";
import { absenceContribution, countsAsAttended } from "@/lib/attendance/status";
import { ydoAbsenceTotals } from "@/lib/ydo/absence";
import {
  getYdoTransferRows,
  lockYdoPeriod,
  resolveYdoCarry,
  ydoEnrollmentFields,
} from "@/lib/ydo/service";

import type { ParsedEnrollmentRow } from "./excel-parser";
import { normalizePersonName } from "@/lib/students/name";
import { courseAccessWhere, requireCoursePermission } from "@/lib/courses/permissions";

export type EnrollmentPreviewRow = ParsedEnrollmentRow & {
  action: "CREATE" | "UPDATE" | "ERROR";
  transfer?: { hours: number | null; branch: string | null; fromPhase: number | null };
};

async function assertOwnedCourse(teacherId: string, courseId: string) {
  await requireCoursePermission(teacherId, courseId, "ENROLLMENT_MANAGE");
  return prisma.course.findUniqueOrThrow({
    where: { id: courseId },
    select: { id: true, name: true, academicPeriodId: true, ydoPhase: true },
  });
}

export async function previewEnrollments(
  teacherId: string,
  courseId: string,
  rows: ParsedEnrollmentRow[],
  db: Prisma.TransactionClient = prisma,
) {
  const course = await db.course.findFirst({
    where: { id: courseId, ...courseAccessWhere(teacherId, "ENROLLMENT_MANAGE") },
    select: { id: true, academicPeriodId: true, ydoPhase: true, ydoStartsOn: true },
  });
  if (!course) throw new ApiError(404, "COURSE_NOT_FOUND", "Ders bulunamadı.");

  const existing = await db.enrollment.findMany({
    where: {
      courseId,
      schoolNumberOnList: { in: rows.map((row) => row.schoolNumber).filter(Boolean) },
    },
    select: { schoolNumberOnList: true },
  });
  const existingNumbers = new Set(existing.map((row) => row.schoolNumberOnList));
  const transfers = course.academicPeriodId && course.ydoPhase && course.ydoStartsOn
    ? await getYdoTransferRows(
        db,
        {
          academicPeriodId: course.academicPeriodId,
          ydoPhase: course.ydoPhase,
          ydoStartsOn: course.ydoStartsOn,
        },
        rows.filter((row) => row.errors.length === 0).map((row) => row.schoolNumber),
        courseId,
      )
    : undefined;
  const previewRows: EnrollmentPreviewRow[] = rows.map((row) => {
    const transfer = transfers?.get(row.schoolNumber);
    const errors = transfer?.error ? [...row.errors, transfer.error] : row.errors;
    return {
      ...row,
      errors,
      transfer: transfer
        ? { hours: transfer.hours, branch: transfer.branch, fromPhase: transfer.fromPhase }
        : undefined,
      action: errors.length ? "ERROR" : existingNumbers.has(row.schoolNumber) ? "UPDATE" : "CREATE",
    };
  });

  const validRows = previewRows.filter((row) => row.action !== "ERROR");
  const mandatoryCount = validRows.filter((row) => row.isMandatory).length;
  const optionalCount = validRows.length - mandatoryCount;

  return {
    rows: previewRows,
    transfers,
    ydoPeriodId: course.ydoPhase ? course.academicPeriodId : null,
    ydoPhase: course.ydoPhase,
    summary: {
      total: previewRows.length,
      valid: validRows.length,
      invalid: previewRows.filter((row) => row.action === "ERROR").length,
      create: previewRows.filter((row) => row.action === "CREATE").length,
      update: previewRows.filter((row) => row.action === "UPDATE").length,
      mandatoryCount,
      optionalCount,
    },
  };
}

export async function importEnrollments(
  teacherId: string,
  courseId: string,
  rows: ParsedEnrollmentRow[],
  context: RequestContext,
  transaction?: Prisma.TransactionClient,
) {
  async function runImport(tx: Prisma.TransactionClient) {
    const course = await tx.course.findFirst({
      where: { id: courseId, ...courseAccessWhere(teacherId, "ENROLLMENT_MANAGE") },
      select: { academicPeriodId: true, ydoPhase: true },
    });
    if (course?.academicPeriodId && course.ydoPhase) {
      await lockYdoPeriod(tx, course.academicPeriodId);
    }
    const preview = await previewEnrollments(teacherId, courseId, rows, tx);
    if (preview.summary.invalid > 0) {
      throw new ApiError(
        422,
        "INVALID_ENROLLMENT_ROWS",
        preview.rows.find((row) => row.action === "ERROR")?.errors[0] ?? "Hatalı satırlar düzeltilmeden öğrenci listesi kaydedilemez.",
      );
    }

    const schoolNumbers = rows.map((row) => row.schoolNumber);
    const [existingEnrollments, studentCandidates] = await Promise.all([
      tx.enrollment.findMany({
        where: { courseId, schoolNumberOnList: { in: schoolNumbers } },
        select: { schoolNumberOnList: true, matchedUserId: true, ydoSourceEnrollmentId: true },
      }),
      tx.user.findMany({
        where: { roles: { has: "STUDENT" }, schoolNumber: { in: schoolNumbers } },
        select: { id: true, schoolNumber: true, normalizedName: true },
      }),
    ]);
    const existingByNumber = new Map(
      existingEnrollments.map((enrollment) => [enrollment.schoolNumberOnList, enrollment]),
    );
    const studentsByIdentity = new Map<string, typeof studentCandidates>();
    for (const student of studentCandidates) {
      if (!student.schoolNumber || !student.normalizedName) continue;
      const key = `${student.schoolNumber}\u0000${student.normalizedName}`;
      const candidates = studentsByIdentity.get(key) ?? [];
      candidates.push(student);
      studentsByIdentity.set(key, candidates);
    }

    for (const row of rows) {
      const existingEnrollment = existingByNumber.get(row.schoolNumber);
      const candidates = studentsByIdentity.get(
        `${row.schoolNumber}\u0000${row.normalizedName}`,
      );
      const matchedStudent = candidates?.length === 1 ? candidates[0] : undefined;
      const shouldAutoMatch = !existingEnrollment?.matchedUserId && matchedStudent;
      const transfer = preview.transfers?.get(row.schoolNumber);
      const shouldLinkSource =
        Boolean(preview.ydoPeriodId) &&
        !existingEnrollment?.ydoSourceEnrollmentId &&
        Boolean(transfer?.sourceId);
      const enrollment = await tx.enrollment.upsert({
        where: {
          courseId_schoolNumberOnList: {
            courseId,
            schoolNumberOnList: row.schoolNumber,
          },
        },
        create: {
          courseId,
          ydoPeriodId: preview.ydoPeriodId,
          ydoPhase: preview.ydoPhase,
          ydoCarriedHours: transfer?.hours,
          ydoSourceEnrollmentId: transfer?.sourceId,
          fullNameOnList: row.fullName,
          normalizedNameOnList: row.normalizedName,
          schoolNumberOnList: row.schoolNumber,
          isMandatory: row.isMandatory,
          matchedUserId: matchedStudent?.id,
          matchedAt: matchedStudent ? new Date() : undefined,
        },
        update: {
          fullNameOnList: row.fullName,
          normalizedNameOnList: row.normalizedName,
          isMandatory: row.isMandatory,
          ...(shouldLinkSource
            ? { ydoSourceEnrollmentId: transfer?.sourceId, ydoCarriedHours: transfer?.hours }
            : {}),
          matchedUserId: shouldAutoMatch ? matchedStudent.id : undefined,
          matchedAt: shouldAutoMatch ? new Date() : undefined,
          archivedAt: null,
        },
        select: { id: true, matchedUserId: true },
      });
      if (enrollment.matchedUserId) {
        await tx.attendanceRecord.updateMany({
          where: { enrollmentId: enrollment.id, studentId: null },
          data: { studentId: enrollment.matchedUserId },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        actorId: teacherId,
        action: "ENROLLMENTS_IMPORTED",
        entityType: "Course",
        entityId: courseId,
        after: {
          total: preview.summary.total,
          created: preview.summary.create,
          updated: preview.summary.update,
        },
        ...context,
      },
    });
    return preview.summary;
  }

  return transaction ? runImport(transaction) : prisma.$transaction(runImport, { timeout: 20_000 });
}

export type CourseStudentItem = {
  id: string;
  fullName: string;
  schoolNumber: string;
  isMandatory: boolean;
  createdAt: Date;
  matchedUserId: string | null;
  matchedAt: Date | null;
  matchedUser: {
    id: string;
    name: string | null;
    email: string | null;
    image: string | null;
    schoolNumber: string | null;
  } | null;
  stats: {
    totalSessions: number;
    attendedCount: number;
    absentCount: number;
    ydo?: { carried: number; local: number; total: number };
    attendanceRate: number;
    isFailed: boolean;
    isAtLimit: boolean;
    isNearLimit: boolean;
  };
};

export type CourseStudentsData = {
  course: {
    id: string;
    name: string;
    code: string;
    mandatoryAlertLimit: number | null;
    weeklySessionCount: number;
    totalWeeks: number;
    totalClosedSessions: number;
    ydoPhase: number | null;
  };
  students: CourseStudentItem[];
  summary: {
    totalStudents: number;
    mandatoryCount: number;
    optionalCount: number;
    matchedCount: number;
    unmatchedCount: number;
    alertCount: number;
  };
};

export async function getCourseStudents(
  teacherId: string,
  courseId: string,
): Promise<CourseStudentsData> {
  const course = await prisma.course.findFirst({
    where: { id: courseId, ...courseAccessWhere(teacherId, "COURSE_VIEW") },
    select: {
      id: true,
      name: true,
      code: true,
      mandatoryAlertLimit: true,
      ydoPhase: true,
      weeklySessionCount: true,
      totalWeeks: true,
      attendanceSessions: {
        where: { status: "CLOSED" },
        select: { id: true },
      },
      enrollments: {
        where: { archivedAt: null },
        orderBy: [{ fullNameOnList: "asc" }],
        select: {
          id: true,
          ...ydoEnrollmentFields,
          fullNameOnList: true,
          schoolNumberOnList: true,
          isMandatory: true,
          matchedUserId: true,
          matchedAt: true,
          createdAt: true,
          matchedUser: {
            select: {
              id: true,
              name: true,
              email: true,
              image: true,
              schoolNumber: true,
            },
          },
          attendanceRecords: {
            where: { session: { status: "CLOSED" } },
            select: { status: true },
          },
        },
      },
    },
  });

  if (!course) {
    throw new ApiError(404, "COURSE_NOT_FOUND", "Ders bulunamadı.");
  }

  const totalClosedSessions = course.attendanceSessions.length;

  const getCarry = await resolveYdoCarry(prisma, course.enrollments);
  const students: CourseStudentItem[] = course.enrollments.map((enrollment) => {
    const attendedCount = enrollment.attendanceRecords.filter((record) => countsAsAttended(record.status)).length;
    const recordedAbsence = enrollment.attendanceRecords.reduce(
      (total, record) => total + absenceContribution(record.status),
      0,
    );
    const rawAbsences = recordedAbsence + Math.max(
      0,
      totalClosedSessions - enrollment.attendanceRecords.length,
    );
    const ydo = enrollment.ydoPeriodId
      ? ydoAbsenceTotals(rawAbsences, { ...enrollment, ydoCarriedHours: getCarry(enrollment) })
      : undefined;
    const absentCount = ydo?.total ?? rawAbsences;
    const attendanceRate =
      totalClosedSessions > 0
        ? Math.round((attendedCount / totalClosedSessions) * 100)
        : 100;
    const limit = course.mandatoryAlertLimit;
    const { isFailed, isAtLimit, isNearLimit } = calculateAbsenceLimitStatus(
      absentCount,
      limit,
      enrollment.isMandatory,
    );

    return {
      id: enrollment.id,
      fullName: enrollment.fullNameOnList,
      schoolNumber: enrollment.schoolNumberOnList,
      isMandatory: enrollment.isMandatory,
      createdAt: enrollment.createdAt,
      matchedUserId: enrollment.matchedUserId,
      matchedAt: enrollment.matchedAt,
      matchedUser: enrollment.matchedUser,
      stats: {
        totalSessions: totalClosedSessions,
        attendedCount,
        absentCount,
        ydo,
        attendanceRate,
        isFailed,
        isAtLimit,
        isNearLimit,
      },
    };
  });

  const summary = {
    totalStudents: students.length,
    mandatoryCount: students.filter((s) => s.isMandatory).length,
    optionalCount: students.filter((s) => !s.isMandatory).length,
    matchedCount: students.filter((s) => Boolean(s.matchedUserId)).length,
    unmatchedCount: students.filter((s) => !s.matchedUserId).length,
    alertCount: students.filter(
      (student) =>
        student.stats.isFailed || student.stats.isAtLimit || student.stats.isNearLimit,
    ).length,
  };

  return {
    course: {
      id: course.id,
      name: course.name,
      code: course.code,
      mandatoryAlertLimit: course.mandatoryAlertLimit,
      weeklySessionCount: course.weeklySessionCount,
      totalWeeks: course.totalWeeks,
      totalClosedSessions,
      ydoPhase: course.ydoPhase,
    },
    students,
    summary,
  };
}

export async function addCourseStudent(
  teacherId: string,
  courseId: string,
  data: {
    fullName: string;
    schoolNumber: string;
    isMandatory: boolean;
  },
  context: RequestContext,
) {
  const course = await assertOwnedCourse(teacherId, courseId);

  const fullName = data.fullName.trim();
  const schoolNumber = data.schoolNumber.trim();
  const isMandatory = Boolean(data.isMandatory);
  const normalizedName = normalizePersonName(fullName);

  if (!fullName || !schoolNumber) {
    throw new ApiError(400, "INVALID_STUDENT_DATA", "Ad Soyad ve Öğrenci Numarası zorunludur.");
  }

  const existing = await prisma.enrollment.findUnique({
    where: {
      courseId_schoolNumberOnList: {
        courseId,
        schoolNumberOnList: schoolNumber,
      },
    },
  });

  if (course.academicPeriodId && course.ydoPhase && (!existing || existing.archivedAt)) {
    await importEnrollments(
      teacherId,
      courseId,
      [{ rowNumber: 1, fullName, normalizedName, schoolNumber, isMandatory, errors: [] }],
      context,
    );
    return prisma.enrollment.findUniqueOrThrow({
      where: { courseId_schoolNumberOnList: { courseId, schoolNumberOnList: schoolNumber } },
      include: { matchedUser: { select: { id: true, name: true, email: true, image: true, schoolNumber: true } } },
    });
  }

  if (existing) {
    if (!existing.archivedAt) {
      throw new ApiError(409, "ENROLLMENT_ALREADY_EXISTS", "Bu öğrenci numarası zaten derste kayıtlı.");
    }
    return prisma.$transaction(async (tx) => {
      const restored = await tx.enrollment.update({
        where: { id: existing.id },
        data: {
          fullNameOnList: fullName,
          normalizedNameOnList: normalizedName,
          isMandatory,
          archivedAt: null,
        },
        include: {
          matchedUser: {
            select: {
              id: true,
              name: true,
              email: true,
              image: true,
              schoolNumber: true,
            },
          },
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: teacherId,
          action: "ENROLLMENT_RESTORED",
          entityType: "Enrollment",
          entityId: restored.id,
          before: { archivedAt: existing.archivedAt },
          after: { courseId, fullName, schoolNumber, isMandatory, archivedAt: null },
          ...context,
        },
      });
      return restored;
    });
  }

  const studentCandidates = await prisma.user.findMany({
    where: {
      roles: { has: "STUDENT" },
      schoolNumber,
    },
    select: { id: true, schoolNumber: true, normalizedName: true },
  });

  const exactCandidates = studentCandidates.filter(
    (candidate) => candidate.normalizedName === normalizedName,
  );
  const matchedStudent = exactCandidates.length === 1 ? exactCandidates[0] : undefined;

  const created = await prisma.$transaction(async (tx) => {
    const enrollment = await tx.enrollment.create({
      data: {
        courseId,
        fullNameOnList: fullName,
        normalizedNameOnList: normalizedName,
        schoolNumberOnList: schoolNumber,
        isMandatory,
        matchedUserId: matchedStudent?.id ?? null,
        matchedAt: matchedStudent ? new Date() : null,
      },
      include: {
        matchedUser: {
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            schoolNumber: true,
          },
        },
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: teacherId,
        action: "ENROLLMENT_CREATED",
        entityType: "Enrollment",
        entityId: enrollment.id,
        after: {
          courseId,
          fullName,
          schoolNumber,
          isMandatory,
          matchedUserId: enrollment.matchedUserId,
        },
        ...context,
      },
    });

    return enrollment;
  });

  return created;
}

export async function updateCourseStudent(
  teacherId: string,
  courseId: string,
  enrollmentId: string,
  data: {
    fullName?: string;
    schoolNumber?: string;
    isMandatory?: boolean;
  },
  context: RequestContext,
) {
  await assertOwnedCourse(teacherId, courseId);

  const current = await prisma.enrollment.findFirst({
    where: { id: enrollmentId, courseId },
  });

  if (!current) {
    throw new ApiError(404, "ENROLLMENT_NOT_FOUND", "Öğrenci kaydı bulunamadı.");
  }

  const newFullName =
    data.fullName !== undefined ? data.fullName.trim() : current.fullNameOnList;
  const newSchoolNumber =
    data.schoolNumber !== undefined ? data.schoolNumber.trim() : current.schoolNumberOnList;
  const newIsMandatory =
    data.isMandatory !== undefined ? Boolean(data.isMandatory) : current.isMandatory;

  if (!newFullName || !newSchoolNumber) {
    throw new ApiError(400, "INVALID_STUDENT_DATA", "Ad Soyad ve Öğrenci Numarası boş bırakılamaz.");
  }

  if (newSchoolNumber !== current.schoolNumberOnList) {
    if (current.ydoPeriodId) {
      throw new ApiError(409, "YDO_STUDENT_NUMBER_LOCKED", "YDO aktarımına bağlı öğrenci numarası değiştirilemez.");
    }
    const duplicate = await prisma.enrollment.findUnique({
      where: {
        courseId_schoolNumberOnList: {
          courseId,
          schoolNumberOnList: newSchoolNumber,
        },
      },
    });
    if (duplicate) {
      throw new ApiError(409, "ENROLLMENT_ALREADY_EXISTS", "Bu öğrenci numarası zaten derste kayıtlı.");
    }
  }

  const normalizedName = normalizePersonName(newFullName);

  let matchedUserId = current.matchedUserId;
  let matchedAt = current.matchedAt;

  if (
    newSchoolNumber !== current.schoolNumberOnList ||
    newFullName !== current.fullNameOnList
  ) {
    const studentCandidates = await prisma.user.findMany({
      where: {
        roles: { has: "STUDENT" },
        schoolNumber: newSchoolNumber,
      },
      select: { id: true, schoolNumber: true, normalizedName: true },
    });
    const exactCandidates = studentCandidates.filter(
      (candidate) => candidate.normalizedName === normalizedName,
    );
    const candidate = exactCandidates.length === 1 ? exactCandidates[0] : undefined;
    if (candidate) {
      matchedUserId = candidate.id;
      matchedAt = new Date();
    } else {
      matchedUserId = null;
      matchedAt = null;
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const enrollment = await tx.enrollment.update({
      where: { id: enrollmentId },
      data: {
        fullNameOnList: newFullName,
        normalizedNameOnList: normalizedName,
        schoolNumberOnList: newSchoolNumber,
        isMandatory: newIsMandatory,
        matchedUserId,
        matchedAt,
      },
      include: {
        matchedUser: {
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            schoolNumber: true,
          },
        },
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: teacherId,
        action: "ENROLLMENT_UPDATED",
        entityType: "Enrollment",
        entityId: enrollmentId,
        before: {
          fullName: current.fullNameOnList,
          schoolNumber: current.schoolNumberOnList,
          isMandatory: current.isMandatory,
        },
        after: {
          fullName: newFullName,
          schoolNumber: newSchoolNumber,
          isMandatory: newIsMandatory,
        },
        ...context,
      },
    });

    return enrollment;
  });

  return updated;
}

export async function deleteCourseStudent(
  teacherId: string,
  courseId: string,
  enrollmentId: string,
  context: RequestContext,
) {
  await assertOwnedCourse(teacherId, courseId);

  const current = await prisma.enrollment.findFirst({
    where: { id: enrollmentId, courseId },
    select: { id: true, fullNameOnList: true, schoolNumberOnList: true },
  });

  if (!current) {
    throw new ApiError(404, "ENROLLMENT_NOT_FOUND", "Öğrenci kaydı bulunamadı.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.enrollment.update({
      where: { id: enrollmentId },
      data: { archivedAt: new Date() },
    });

    await tx.auditLog.create({
      data: {
        actorId: teacherId,
        action: "ENROLLMENT_ARCHIVED",
        entityType: "Enrollment",
        entityId: enrollmentId,
        before: {
          fullName: current.fullNameOnList,
          schoolNumber: current.schoolNumberOnList,
        },
        ...context,
      },
    });
  });

  return { success: true };
}
