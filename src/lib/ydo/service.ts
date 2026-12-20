import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { sessionDateKey } from "@/lib/attendance/slot";
import { courseAccessWhere } from "@/lib/courses/permissions";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/http/api-error";
import type { RequestContext } from "@/lib/http/request-context";
import { ydoAbsenceTotals, ydoBlockRange, type YdoActivePeriod } from "./absence";
import type { ydoAbsenceSchema, YdoBlockInput } from "./schema";
import type { z } from "zod";

type DbClient = Pick<Prisma.TransactionClient, "academicPeriod" | "course" | "enrollment" | "attendanceSession">;

export async function lockYdoPeriod(db: Prisma.TransactionClient, periodId: string) {
  await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${"dersdevam-ydo:" + periodId}))`;
}

export async function resolveYdoPeriod(
  db: Pick<Prisma.TransactionClient, "academicPeriod">,
  periodId?: string | null,
) {
  const period = periodId
    ? await db.academicPeriod.findUnique({
        where: { id: periodId },
        select: { id: true, name: true, startsOn: true, endsOn: true },
      })
    : await db.academicPeriod.findFirst({
        where: { isActive: true },
        select: { id: true, name: true, startsOn: true, endsOn: true },
      });

  if (!period) {
    throw new ApiError(
      422,
      "YDO_ACTIVE_PERIOD_REQUIRED",
      "Hazırlık shuffle listesi açmak için önce yönetici panelinden aktif akademik dönemi (Güz/Bahar) tanımlayın.",
    );
  }
  return period;
}

/** Ders formu için aktif dönemin tarihleri. */
export function getYdoActivePeriod(
  period: { name: string; startsOn: Date; endsOn: Date } | null | undefined,
): YdoActivePeriod | null {
  if (!period) return null;
  return { name: period.name, startsOn: sessionDateKey(period.startsOn), endsOn: sessionDateKey(period.endsOn) };
}

/** Yeni hazırlık dersinin dönemi ve shuffle aralığı; tarihler dönemden hesaplanır, derste saklanmaz. */
export async function getYdoBlockFields(
  db: Pick<Prisma.TransactionClient, "academicPeriod">,
  input: YdoBlockInput,
  periodId?: string | null,
) {
  const period = await resolveYdoPeriod(db, periodId);
  const range = ydoBlockRange(period, input.phase);
  if (range.isEmpty) {
    throw new ApiError(
      422,
      "YDO_DATE_OUTSIDE_PERIOD",
      `${period.name} dönemi ${input.phase}. shuffle için yeterince uzun değil.`,
    );
  }
  return {
    academicPeriodId: period.id,
    periodName: period.name,
    ydoPhase: input.phase,
    ydoStartsOn: range.startsOn,
    ydoEndsOn: range.endsBefore,
    weeks: range.weeks,
  };
}

export const ydoEnrollmentFields = {
  ydoPeriodId: true,
  ydoPhase: true,
  ydoSourceEnrollmentId: true,
  ydoCarriedHours: true,
  ydoCarriedOverride: true,
  ydoLocalAdjustment: true,
} as const;

/** Dersin shuffle aralığını hesaplamak için gereken alanlar (Prisma select). */
export const ydoCourseDates = {
  ydoPhase: true,
  academicPeriod: { select: { startsOn: true, endsOn: true } },
} as const;

type YdoDatedCourse = {
  ydoPhase?: number | null;
  academicPeriod?: { startsOn: Date; endsOn: Date } | null;
};

/** Hazırlık dersinin shuffle aralığı; hazırlık değilse null. */
export function ydoCourseRange(course: YdoDatedCourse) {
  if (!course.ydoPhase || !course.academicPeriod) return null;
  const range = ydoBlockRange(course.academicPeriod, course.ydoPhase);
  return { ydoStartsOn: range.startsOn, ydoEndsOn: range.endsBefore, weeks: range.weeks };
}

export function isInYdoDateRange(course: YdoDatedCourse, day: Date) {
  const range = ydoCourseRange(course);
  return !range || (day >= range.ydoStartsOn && day < range.ydoEndsOn);
}

const absenceCountFields = {
  _count: { select: { attendanceRecords: { where: { session: { status: "CLOSED" }, status: { not: "ABSENT" } } } } },
  course: { select: { _count: { select: { attendanceSessions: { where: { status: "CLOSED" } } } } } },
} satisfies Prisma.EnrollmentSelect;

type LinkedYdoEnrollment = {
  ydoSourceEnrollmentId?: string | null;
  ydoCarriedHours?: number | null;
  ydoCarriedOverride?: number | null;
};

export async function resolveYdoCarry(
  db: Pick<DbClient, "enrollment">,
  enrollments: LinkedYdoEnrollment[],
) {
  const pendingIds = (entries: LinkedYdoEnrollment[]) =>
    entries
      .filter((entry) => entry.ydoCarriedOverride == null)
      .flatMap((entry) => (entry.ydoSourceEnrollmentId ? [entry.ydoSourceEnrollmentId] : []));

  const sourceSelect = { id: true, ...ydoEnrollmentFields, ...absenceCountFields } as const;
  type Source = Prisma.EnrollmentGetPayload<{ select: typeof sourceSelect }>;
  const sources = new Map<string, Source>();

  let pending = pendingIds(enrollments);
  while (pending.length) {
    const batch = await db.enrollment.findMany({ where: { id: { in: pending } }, select: sourceSelect });
    for (const source of batch) sources.set(source.id, source);
    pending = pendingIds(batch).filter((id) => !sources.has(id));
  }

  const totals = new Map<string, number>();
  function carried(entry: LinkedYdoEnrollment): number | null {
    if (entry.ydoCarriedOverride != null) return entry.ydoCarriedOverride;
    const source = entry.ydoSourceEnrollmentId ? sources.get(entry.ydoSourceEnrollmentId) : undefined;
    if (!source) return entry.ydoCarriedHours ?? null;
    if (totals.has(source.id)) return totals.get(source.id)!;
    const raw = Math.max(0, source.course._count.attendanceSessions - source._count.attendanceRecords);
    const total = ydoAbsenceTotals(raw, { ...source, ydoCarriedHours: carried(source) }).total;
    totals.set(source.id, total);
    return total;
  }
  return carried;
}

export type YdoTransferRowInfo = {
  hours: number | null;
  sourceId: string | null;
  branch: string | null;
  fromPhase: number | null;
  error: string | null;
};

export async function getYdoTransferRows(
  db: Pick<DbClient, "enrollment">,
  block: { academicPeriodId: string; ydoPhase: number; ydoStartsOn: Date },
  schoolNumbers: string[],
  courseId?: string,
) {
  if (schoolNumbers.length === 0) {
    return new Map<string, YdoTransferRowInfo>();
  }

  const priorSession = { status: "CLOSED", sessionDate: { lt: block.ydoStartsOn } } satisfies Prisma.AttendanceSessionWhereInput;
  const records = await db.enrollment.findMany({
    where: {
      ydoPeriodId: block.academicPeriodId,
      archivedAt: null,
      schoolNumberOnList: { in: schoolNumbers },
    },
    orderBy: { ydoPhase: "desc" },
    select: {
      id: true,
      ...ydoEnrollmentFields,
      schoolNumberOnList: true,
      courseId: true,
      course: {
        select: {
          branchCode: true,
          _count: { select: { attendanceSessions: { where: priorSession } } },
        },
      },
      _count: { select: { attendanceRecords: { where: { session: priorSession, status: { not: "ABSENT" } } } } },
    },
  });

  const sameCourseByNumber = new Map<string, (typeof records)[number]>();
  const latestOtherByNumber = new Map<string, (typeof records)[number]>();
  for (const record of records) {
    if (courseId && record.courseId === courseId) {
      sameCourseByNumber.set(record.schoolNumberOnList, record);
    } else if (!latestOtherByNumber.has(record.schoolNumberOnList)) {
      latestOtherByNumber.set(record.schoolNumberOnList, record);
    }
  }

  const carried = await resolveYdoCarry(db, [
    ...sameCourseByNumber.values(),
    ...latestOtherByNumber.values(),
  ]);

  return new Map<string, YdoTransferRowInfo>(
    schoolNumbers.map((number) => {
      const other = latestOtherByNumber.get(number);
      const same = sameCourseByNumber.get(number);

      if (other && (other.ydoPhase ?? 0) >= block.ydoPhase) {
        return [
          number,
          {
            hours: null,
            sourceId: null,
            branch: null,
            fromPhase: null,
            error: "Öğrenci bu dönemde aynı veya sonraki bir shuffle listesinde başka bir YDO dersine kayıtlı.",
          },
        ];
      }

      if (other) {
        const raw = Math.max(0, other.course._count.attendanceSessions - other._count.attendanceRecords);
        return [
          number,
          {
            hours: ydoAbsenceTotals(raw, { ...other, ydoCarriedHours: carried(other) }).total,
            sourceId: other.id,
            branch: other.course.branchCode || null,
            fromPhase: other.ydoPhase ?? null,
            error: null,
          },
        ];
      }

      if (same) {
        return [
          number,
          {
            hours: carried(same),
            sourceId: same.ydoSourceEnrollmentId,
            branch: null,
            fromPhase: null,
            error: null,
          },
        ];
      }

      return [number, { hours: null, sourceId: null, branch: null, fromPhase: null, error: null }];
    }),
  );
}

export async function updateYdoAbsence(
  teacherId: string,
  courseId: string,
  enrollmentId: string,
  input: z.infer<typeof ydoAbsenceSchema>,
  context: RequestContext,
) {
  return prisma.$transaction(async (tx) => {
    const course = await tx.course.findFirst({
      where: {
        id: courseId,
        ...courseAccessWhere(teacherId, "COURSE_MANAGE"),
        academicPeriodId: { not: null },
        ydoPhase: { not: null },
        attendanceMode: "PREPARATORY",
      },
      select: { academicPeriodId: true },
    });
    if (!course?.academicPeriodId) {
      throw new ApiError(404, "YDO_COURSE_NOT_FOUND", "Hazırlık YDO dersi bulunamadı.");
    }
    await lockYdoPeriod(tx, course.academicPeriodId);

    const enrollment = await tx.enrollment.findFirst({
      where: { id: enrollmentId, courseId, archivedAt: null },
      select: {
        ...ydoEnrollmentFields,
        ...absenceCountFields,
      },
    });
    if (!enrollment?.ydoPeriodId) {
      throw new ApiError(404, "ENROLLMENT_NOT_FOUND", "Öğrenci kaydı bulunamadı.");
    }

    const raw = Math.max(0, enrollment.course._count.attendanceSessions - enrollment._count.attendanceRecords);
    const updated = await tx.enrollment.update({
      where: { id: enrollmentId },
      data: {
        ydoCarriedOverride: input.carriedHours,
        ydoLocalAdjustment: input.localHours === undefined ? undefined : input.localHours - raw,
      },
      select: ydoEnrollmentFields,
    });

    const getCarry = await resolveYdoCarry(tx, [enrollment, updated]);
    const before = ydoAbsenceTotals(raw, { ...enrollment, ydoCarriedHours: getCarry(enrollment) });
    const after = ydoAbsenceTotals(raw, { ...updated, ydoCarriedHours: getCarry(updated) });

    await tx.auditLog.create({
      data: {
        actorId: teacherId,
        action: "YDO_ABSENCE_CORRECTED",
        entityType: "Enrollment",
        entityId: enrollmentId,
        before,
        after: { ...after, courseId, reason: input.reason },
        ...context,
      },
    });

    return after;
  });
}
