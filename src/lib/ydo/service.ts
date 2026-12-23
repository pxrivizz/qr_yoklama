import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { courseAccessWhere } from "@/lib/courses/permissions";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/http/api-error";
import type { RequestContext } from "@/lib/http/request-context";
import { isYdoPhase, YDO_FIRST_PHASE, ydoAbsenceTotals, ydoPhaseLabel } from "./absence";
import type { YdoTransferPreview } from "./carry-edits";
import type { ydoAbsenceSchema } from "./schema";
import type { z } from "zod";

type DbClient = Pick<Prisma.TransactionClient, "course" | "enrollment" | "attendanceSession">;

/** YDO aktarımları ve düzeltmeleri tek bir kilitle sıraya girer. */
export async function lockYdo(db: Prisma.TransactionClient) {
  await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${"dersdevam-ydo"}))`;
}

export const ydoEnrollmentFields = {
  ydoPhase: true,
  ydoSourceEnrollmentId: true,
  ydoCarriedHours: true,
  ydoCarriedOverride: true,
  ydoLocalAdjustment: true,
  ydoYearlyLimitOverride: true,
} as const;

/** Öğrencinin bir sonraki shuffle listesine aktarılmadığı kayıtlar: güncel liste budur. */
export const currentYdoEnrollmentWhere = {
  ydoDerivedEnrollments: { none: { archivedAt: null } },
} satisfies Prisma.EnrollmentWhereInput;

/** Bir sonraki shuffle'a aktarılmış aktif kayıtlar. */
export const transferredYdoEnrollmentWhere = {
  archivedAt: null,
  ydoDerivedEnrollments: { some: { archivedAt: null } },
} satisfies Prisma.EnrollmentWhereInput;

/**
 * Bir sonraki shuffle öğrencilerini bu dersten aktardıysa hazırlık dersi biter; plandan ve
 * risk kartından düşer. Aktarılmadan ayrılan öğrenciler dersi açık tutmaz.
 */
export function isCurrentYdoCourse(course: { ydoPhase?: number | null; transferredEnrollmentCount: number }) {
  if (!isYdoPhase(course.ydoPhase)) return true;
  return course.transferredEnrollmentCount === 0;
}

const absenceCountFields = {
  _count: { select: { attendanceRecords: { where: { session: { status: "CLOSED" }, status: { not: "ABSENT" } } } } },
  course: {
    select: {
      branchCode: true,
      ydoPhase: true,
      mandatoryAlertLimit: true,
      ydoLimitInherited: true,
      _count: { select: { attendanceSessions: { where: { status: "CLOSED" } } } },
    },
  },
} satisfies Prisma.EnrollmentSelect;

type LinkedYdoEnrollment = {
  ydoSourceEnrollmentId?: string | null;
  ydoCarriedHours?: number | null;
  ydoCarriedOverride?: number | null;
  ydoYearlyLimitOverride?: number | null;
};

type YdoCourseLimit = {
  ydoPhase?: number | null;
  mandatoryAlertLimit?: number | null;
  /** Zorunlu alan: okumayı unutan sorgu öğrencinin kendi hakkını ezmesin. */
  ydoLimitInherited: boolean;
};

/**
 * Öğrencinin 0. Shuffle'dan başlayan aktarım zincirini çözer.
 * - carried: önceki shuffle'lardan devreden toplam saat.
 * - yearlyLimit: yıllık devamsızlık hakkı. Sıra: öğrenciye özel hak → hocanın bu derste girdiği
 *   hak → önceki shuffle'dan gelen hak → dersin dokunulmamış (sistemden gelen) hakkı.
 *   Hiçbiri yoksa bilinmez (null).
 */
export async function resolveYdoChain(
  db: Pick<DbClient, "enrollment">,
  enrollments: LinkedYdoEnrollment[],
) {
  const sourceIds = (entries: LinkedYdoEnrollment[]) =>
    entries.flatMap((entry) => (entry.ydoSourceEnrollmentId ? [entry.ydoSourceEnrollmentId] : []));

  const sourceSelect = { id: true, ...ydoEnrollmentFields, ...absenceCountFields } as const;
  type Source = Prisma.EnrollmentGetPayload<{ select: typeof sourceSelect }>;
  const sources = new Map<string, Source>();

  let pending = [...new Set(sourceIds(enrollments))];
  while (pending.length) {
    const batch = await db.enrollment.findMany({ where: { id: { in: pending } }, select: sourceSelect });
    for (const source of batch) sources.set(source.id, source);
    pending = [...new Set(sourceIds(batch))].filter((id) => !sources.has(id));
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

  function yearlyLimit(entry: LinkedYdoEnrollment, course?: YdoCourseLimit | null): number | null {
    if (entry.ydoYearlyLimitOverride != null) return entry.ydoYearlyLimitOverride;
    const courseLimit = course?.mandatoryAlertLimit ?? null;
    if (courseLimit !== null && !course?.ydoLimitInherited) return courseLimit;
    const source = entry.ydoSourceEnrollmentId ? sources.get(entry.ydoSourceEnrollmentId) : undefined;
    return (source ? yearlyLimit(source, source.course) : null) ?? courseLimit;
  }

  /** Öğrencinin aktarıldığı bir önceki kayıt. */
  const source = (entry: LinkedYdoEnrollment) =>
    entry.ydoSourceEnrollmentId ? sources.get(entry.ydoSourceEnrollmentId) : undefined;

  return { carried, yearlyLimit, source };
}

export type YdoTransferRowInfo = YdoTransferPreview & {
  sourceId: string | null;
  /** Öğrenci bu derste zaten aktif kayıtlı. */
  isEnrolled: boolean;
  /** Önceki shuffle'dan gelen yıllık hak; bilinmiyorsa null. */
  yearlyLimit: number | null;
  error: string | null;
};

/** Önceki shuffle kaydı olmayan öğrenci: devreden saat 0 sayılır, hoca değiştirebilir. */
export const YDO_NO_SOURCE_WARNING = "Kayıt yok";

/** Önizlemede ekrana gönderilen alanlar. */
export function toYdoTransferPreview(transfer: YdoTransferRowInfo | undefined): YdoTransferPreview | undefined {
  return transfer && {
    hours: transfer.hours,
    systemHours: transfer.systemHours,
    branch: transfer.branch,
    fromPhase: transfer.fromPhase,
    warning: transfer.warning,
  };
}

/**
 * Yeni shuffle listesine girecek öğrencilerin önceki shuffle kayıtlarını bulur.
 * Öğrencinin yılı, en son 0. Shuffle kaydıyla başlar; daha eski kayıtlar geçen yıla aittir.
 * - Kaynak: bu yıl içinde, bu shuffle'dan küçük numaralı, henüz aktarılmamış en son kayıt.
 * - Bu yıl aynı veya sonraki bir shuffle'da başka bir derste güncel kaydı olan öğrenci reddedilir.
 * - Kaynağı olmayan öğrenci uyarıyla kabul edilir. 0. Shuffle yılı başlatır: aktarım ve uyarı yoktur.
 */
export async function getYdoTransferRows(
  db: Pick<DbClient, "enrollment">,
  block: { ydoPhase: number },
  schoolNumbers: string[],
  courseId?: string,
) {
  if (schoolNumbers.length === 0) {
    return new Map<string, YdoTransferRowInfo>();
  }

  const priorSession = { status: "CLOSED" } satisfies Prisma.AttendanceSessionWhereInput;
  const records = await db.enrollment.findMany({
    where: {
      ydoPhase: { not: null },
      archivedAt: null,
      course: { archivedAt: null },
      schoolNumberOnList: { in: schoolNumbers },
      OR: [
        ...(courseId ? [{ courseId }] : []),
        currentYdoEnrollmentWhere,
        { ydoPhase: YDO_FIRST_PHASE },
      ],
    },
    orderBy: [{ ydoPhase: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      ...ydoEnrollmentFields,
      schoolNumberOnList: true,
      courseId: true,
      createdAt: true,
      _count: {
        select: {
          attendanceRecords: { where: { session: priorSession, status: { not: "ABSENT" } } },
          ydoDerivedEnrollments: { where: { archivedAt: null } },
        },
      },
      course: {
        select: {
          branchCode: true,
          mandatoryAlertLimit: true,
          ydoLimitInherited: true,
          _count: { select: { attendanceSessions: { where: priorSession } } },
        },
      },
    },
  });
  type TransferRecord = (typeof records)[number];

  const byNumber = new Map<string, TransferRecord[]>();
  for (const record of records) {
    const list = byNumber.get(record.schoolNumberOnList) ?? [];
    list.push(record);
    byNumber.set(record.schoolNumberOnList, list);
  }

  const sameCourseByNumber = new Map<string, TransferRecord>();
  const laterByNumber = new Map<string, TransferRecord>();
  const sourceByNumber = new Map<string, TransferRecord>();
  for (const [number, list] of byNumber) {
    const same = courseId ? list.find((record) => record.courseId === courseId) : undefined;
    if (same) {
      sameCourseByNumber.set(number, same);
      continue;
    }
    if (block.ydoPhase === YDO_FIRST_PHASE) continue;
    const yearStart = list
      .filter((record) => record.ydoPhase === YDO_FIRST_PHASE)
      .reduce<Date | null>((latest, record) => (!latest || record.createdAt > latest ? record.createdAt : latest), null);
    const currentThisYear = list.filter((record) =>
      record._count.ydoDerivedEnrollments === 0 && (!yearStart || record.createdAt >= yearStart));
    const later = currentThisYear.find((record) => (record.ydoPhase ?? 0) >= block.ydoPhase);
    if (later) laterByNumber.set(number, later);
    const source = currentThisYear.find((record) => (record.ydoPhase ?? 0) < block.ydoPhase);
    if (source) sourceByNumber.set(number, source);
  }

  const { carried, yearlyLimit, source: sourceOf } = await resolveYdoChain(db, [
    ...sameCourseByNumber.values(),
    ...sourceByNumber.values(),
  ]);

  const noSourceWarning = block.ydoPhase === YDO_FIRST_PHASE ? null : YDO_NO_SOURCE_WARNING;
  const empty = {
    hours: null,
    systemHours: null,
    sourceId: null,
    isEnrolled: false,
    branch: null,
    fromPhase: null,
    yearlyLimit: null,
    error: null,
    warning: null,
  };
  return new Map<string, YdoTransferRowInfo>(
    schoolNumbers.map((number) => {
      const same = sameCourseByNumber.get(number);
      if (same) {
        return [
          number,
          {
            ...empty,
            hours: carried(same),
            systemHours: carried({ ...same, ydoCarriedOverride: null }),
            sourceId: same.ydoSourceEnrollmentId,
            isEnrolled: true,
            branch: sourceOf(same)?.course.branchCode || null,
            fromPhase: sourceOf(same)?.course.ydoPhase ?? null,
            yearlyLimit: yearlyLimit(same),
            warning: same.ydoSourceEnrollmentId ? null : noSourceWarning,
          },
        ];
      }

      const later = laterByNumber.get(number);
      if (later) {
        return [
          number,
          {
            ...empty,
            error: later.ydoPhase === block.ydoPhase
              ? "Öğrenci bu shuffle listesinde başka bir YDO dersine kayıtlı."
              : `Öğrenci ${ydoPhaseLabel(later.ydoPhase)} listesinde kayıtlı; önceki bir shuffle'a eklenemez.`,
          },
        ];
      }

      const source = sourceByNumber.get(number);
      if (source) {
        const raw = Math.max(0, source.course._count.attendanceSessions - source._count.attendanceRecords);
        const hours = ydoAbsenceTotals(raw, { ...source, ydoCarriedHours: carried(source) }).total;
        return [
          number,
          {
            ...empty,
            hours,
            systemHours: hours,
            yearlyLimit: yearlyLimit(source, source.course),
            sourceId: source.id,
            branch: source.course.branchCode || null,
            fromPhase: source.ydoPhase ?? null,
          },
        ];
      }

      return [
        number,
        { ...empty, warning: noSourceWarning },
      ];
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
        ydoPhase: { not: null },
        attendanceMode: "PREPARATORY",
      },
      select: { ydoPhase: true, mandatoryAlertLimit: true, ydoLimitInherited: true },
    });
    if (!course) {
      throw new ApiError(404, "YDO_COURSE_NOT_FOUND", "Hazırlık YDO dersi bulunamadı.");
    }
    await lockYdo(tx);

    const enrollment = await tx.enrollment.findFirst({
      where: { id: enrollmentId, courseId, archivedAt: null },
      select: {
        ...ydoEnrollmentFields,
        ...absenceCountFields,
      },
    });
    if (!enrollment || !isYdoPhase(enrollment.ydoPhase)) {
      throw new ApiError(404, "ENROLLMENT_NOT_FOUND", "Öğrenci kaydı bulunamadı.");
    }
    if (input.yearlyLimit !== undefined && (enrollment.ydoSourceEnrollmentId || course.ydoPhase === YDO_FIRST_PHASE)) {
      throw new ApiError(
        422,
        "YDO_YEARLY_LIMIT_INHERITED",
        course.ydoPhase === YDO_FIRST_PHASE
          ? "0. Shuffle'da yıllık hak ders ayarlarından girilir."
          : "Bu öğrencinin yıllık hakkı önceki shuffle'dan veya ders ayarlarından gelir; buradan değiştirilemez.",
      );
    }

    const raw = Math.max(0, enrollment.course._count.attendanceSessions - enrollment._count.attendanceRecords);
    const updated = await tx.enrollment.update({
      where: { id: enrollmentId },
      data: {
        ydoCarriedOverride: input.carriedHours,
        ydoLocalAdjustment: input.localHours === undefined ? undefined : input.localHours - raw,
        ydoYearlyLimitOverride: input.yearlyLimit,
      },
      select: ydoEnrollmentFields,
    });

    const chain = await resolveYdoChain(tx, [enrollment, updated]);
    const snapshot = (entry: typeof updated) => ({
      ...ydoAbsenceTotals(raw, { ...entry, ydoCarriedHours: chain.carried(entry) }),
      yearlyLimit: chain.yearlyLimit(entry, course),
    });
    const before = snapshot(enrollment);
    const after = snapshot(updated);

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

/**
 * Kaydın devamsızlık hakkı: YDO'da çözülmüş yıllık hak, diğer derslerde dersin hakkı.
 * `chain` aynı listedeki kayıtlar için bir kez `resolveYdoChain` ile hazırlanır.
 */
export function enrollmentAbsenceLimit(
  chain: Awaited<ReturnType<typeof resolveYdoChain>>,
  enrollment: LinkedYdoEnrollment,
  course: YdoCourseLimit,
) {
  return isYdoPhase(course.ydoPhase) ? chain.yearlyLimit(enrollment, course) : (course.mandatoryAlertLimit ?? null);
}
