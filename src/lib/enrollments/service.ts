import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/http/api-error";
import type { RequestContext } from "@/lib/http/request-context";
import { summarizeEnrollmentAttendance, type YdoAttendanceSummary } from "@/lib/attendance/enrollment-summary";
import { isYdoPhase, YDO_FIRST_PHASE } from "@/lib/ydo/absence";
import type { YdoTransferPreview } from "@/lib/ydo/carry-edits";
import type { YdoCarriedEntries } from "@/lib/ydo/schema";
import {
  getYdoTransferRows,
  lockYdo,
  resolveYdoChain,
  toYdoTransferPreview,
  ydoEnrollmentFields,
} from "@/lib/ydo/service";

import type { ParsedEnrollmentRow } from "./excel-parser";
import { normalizePersonName } from "@/lib/students/name";
import { courseAccessWhere, requireCoursePermission } from "@/lib/courses/permissions";

export type EnrollmentPreviewRow = ParsedEnrollmentRow & {
  action: "CREATE" | "UPDATE" | "ERROR";
  transfer?: YdoTransferPreview;
};

async function assertOwnedCourse(teacherId: string, courseId: string) {
  await requireCoursePermission(teacherId, courseId, "ENROLLMENT_MANAGE");
  return prisma.course.findUniqueOrThrow({
    where: { id: courseId },
    select: { id: true, name: true, ydoPhase: true },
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
    select: { id: true, ydoPhase: true },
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
  const transfers = isYdoPhase(course.ydoPhase)
    ? await getYdoTransferRows(
        db,
        { ydoPhase: course.ydoPhase },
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
      transfer: toYdoTransferPreview(transfer),
      action: errors.length ? "ERROR" : existingNumbers.has(row.schoolNumber) ? "UPDATE" : "CREATE",
    };
  });

  const validRows = previewRows.filter((row) => row.action !== "ERROR");
  const mandatoryCount = validRows.filter((row) => row.isMandatory).length;
  const optionalCount = validRows.length - mandatoryCount;

  return {
    rows: previewRows,
    transfers,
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

/** Elle girilen devreden saatleri denetler; asistan devamsızlık düzeltemez. */
async function assertCarriedEntries(
  tx: Prisma.TransactionClient,
  teacherId: string,
  courseId: string,
  ydoPhase: number | null | undefined,
  schoolNumbers: Set<string>,
  entries: YdoCarriedEntries,
) {
  const numbers = Object.keys(entries);
  if (numbers.length === 0) return;
  if (!isYdoPhase(ydoPhase) || ydoPhase === YDO_FIRST_PHASE) {
    throw new ApiError(422, "YDO_CARRIED_NOT_ALLOWED", "Devreden saat yalnızca 1., 2. ve 3. Shuffle'da girilebilir.");
  }
  if (numbers.some((number) => !schoolNumbers.has(number))) {
    throw new ApiError(422, "YDO_CARRIED_UNKNOWN_STUDENT", "Devreden saati girilen bir öğrenci listede yok. Dosyayı yeniden önizleyin.");
  }
  const manageable = await tx.course.findFirst({
    where: { id: courseId, ...courseAccessWhere(teacherId, "COURSE_MANAGE") },
    select: { id: true },
  });
  if (!manageable) {
    throw new ApiError(403, "YDO_CARRIED_FORBIDDEN", "Devreden saati yalnızca dersin hocası değiştirebilir.");
  }
}

export async function importEnrollments(
  teacherId: string,
  courseId: string,
  rows: ParsedEnrollmentRow[],
  context: RequestContext,
  options: { tx?: Prisma.TransactionClient; carriedEntries?: YdoCarriedEntries } = {},
) {
  const carriedEntries = options.carriedEntries ?? {};
  async function runImport(tx: Prisma.TransactionClient) {
    const course = await tx.course.findFirst({
      where: { id: courseId, ...courseAccessWhere(teacherId, "ENROLLMENT_MANAGE") },
      select: { ydoPhase: true },
    });
    if (isYdoPhase(course?.ydoPhase)) {
      await lockYdo(tx);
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
    await assertCarriedEntries(tx, teacherId, courseId, preview.ydoPhase, new Set(schoolNumbers), carriedEntries);
    const carriedChanges: Array<{ enrollmentId: string; before: number; after: number }> = [];
    const [existingEnrollments, studentCandidates] = await Promise.all([
      tx.enrollment.findMany({
        where: { courseId, schoolNumberOnList: { in: schoolNumbers } },
        select: { schoolNumberOnList: true, matchedUserId: true },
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
      // Arşivden dönen öğrenci, önizlemede görünen kaynak ve saatle yeniden başlar.
      const isRestored = isYdoPhase(preview.ydoPhase) && !transfer?.isEnrolled;
      const systemHours = transfer?.systemHours ?? 0;
      const entry = carriedEntries[row.schoolNumber];
      // Dokunulmayan (undefined) kayıtta önceki düzeltme korunur; sistemle aynı değer elle girilmiş sayılmaz.
      const carriedOverride =
        entry === undefined ? (isRestored ? null : undefined) : entry === systemHours ? null : entry;
      const enrollment = await tx.enrollment.upsert({
        where: {
          courseId_schoolNumberOnList: {
            courseId,
            schoolNumberOnList: row.schoolNumber,
          },
        },
        create: {
          courseId,
          ydoPhase: preview.ydoPhase,
          ydoCarriedHours: transfer?.hours,
          ydoSourceEnrollmentId: transfer?.sourceId,
          ydoCarriedOverride: carriedOverride,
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
          ...(isRestored
            ? { ydoSourceEnrollmentId: transfer?.sourceId ?? null, ydoCarriedHours: transfer?.hours ?? null }
            : {}),
          ydoCarriedOverride: carriedOverride,
          matchedUserId: shouldAutoMatch ? matchedStudent.id : undefined,
          matchedAt: shouldAutoMatch ? new Date() : undefined,
          archivedAt: null,
        },
        select: { id: true, matchedUserId: true },
      });
      const hoursBefore = transfer?.hours ?? 0;
      const hoursAfter = carriedOverride === undefined ? hoursBefore : (carriedOverride ?? systemHours);
      if (hoursAfter !== hoursBefore) {
        carriedChanges.push({ enrollmentId: enrollment.id, before: hoursBefore, after: hoursAfter });
      }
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
          ...(carriedChanges.length ? { carriedChanges } : {}),
        },
        ...context,
      },
    });
    return preview.summary;
  }

  return options.tx ? runImport(options.tx) : prisma.$transaction(runImport, { timeout: 20_000 });
}

export type CourseStudentItem = {
  id: string;
  fullName: string;
  schoolNumber: string;
  isMandatory: boolean;
  createdAt: Date;
  matchedUserId: string | null;
  matchedAt: Date | null;
  /** YDO: öğrenci önceki bir shuffle'dan aktarıldı mı (yıllık hak oradan gelir). */
  ydoHasSource?: boolean;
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
    ydo?: YdoAttendanceSummary;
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
    ydoLimitInherited: boolean;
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
      ydoLimitInherited: true,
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

  const chain = await resolveYdoChain(prisma, course.enrollments);
  const isYdo = isYdoPhase(course.ydoPhase);
  const students: CourseStudentItem[] = course.enrollments.map((enrollment) => {
    const summary = summarizeEnrollmentAttendance({
      closedSessionCount: totalClosedSessions,
      statuses: enrollment.attendanceRecords.map((record) => record.status),
      isMandatory: enrollment.isMandatory,
      limit: isYdo ? chain.yearlyLimit(enrollment, course) : course.mandatoryAlertLimit,
      ydo: { ...enrollment, ydoCarriedHours: chain.carried(enrollment) },
    });

    return {
      id: enrollment.id,
      fullName: enrollment.fullNameOnList,
      schoolNumber: enrollment.schoolNumberOnList,
      isMandatory: enrollment.isMandatory,
      createdAt: enrollment.createdAt,
      matchedUserId: enrollment.matchedUserId,
      matchedAt: enrollment.matchedAt,
      matchedUser: enrollment.matchedUser,
      ydoHasSource: Boolean(enrollment.ydoSourceEnrollmentId),
      stats: {
        totalSessions: summary.totalSessions,
        attendedCount: summary.attendedCount,
        absentCount: summary.absentCount,
        ydo: summary.ydo,
        attendanceRate: summary.attendanceRate,
        isFailed: summary.isFailed,
        isAtLimit: summary.isAtLimit,
        isNearLimit: summary.isNearLimit,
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
      ydoLimitInherited: course.ydoLimitInherited,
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

  if (isYdoPhase(course.ydoPhase) && (!existing || existing.archivedAt)) {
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
    if (isYdoPhase(current.ydoPhase)) {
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
