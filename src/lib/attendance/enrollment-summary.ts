import type { AttendanceStatus } from "@/generated/prisma/enums";
import { calculateAbsenceLimitStatus } from "@/lib/attendance/absence-limit";
import { countsAsAttended, isExcusedStatus } from "@/lib/attendance/status";
import { ydoAbsenceTotals } from "@/lib/ydo/absence";

export type EnrollmentAttendanceInput = {
  /** Dersin kapanmış yoklama oturumu sayısı. */
  closedSessionCount: number;
  /** Öğrencinin kapanmış oturumlardaki kayıt durumları (oturum başına en fazla bir kayıt). */
  statuses: readonly AttendanceStatus[];
  isMandatory: boolean;
  limit: number | null;
  /** YDO kaydıysa devreden saat (çözümlenmiş) ve hoca düzeltmeleri. */
  ydo?: {
    ydoPeriodId?: string | null;
    ydoCarriedHours?: number | null;
    ydoCarriedOverride?: number | null;
    ydoLocalAdjustment?: number;
  };
};

/**
 * Bir öğrencinin bir dersteki devam özetinin tek hesap noktası.
 * - Kaydı olmayan kapalı oturum "Yok" sayılır.
 * - Mazeretli (EXCUSED) devamsızlık sınıra sayılmaz.
 * - YDO kayıtlarında sınır, devreden saat + bu shuffle'daki devamsızlıkla karşılaştırılır.
 * - Katılım yüzdesi yalnızca bu dersin (YDO'da bu shuffle'ın) oturumlarından hesaplanır.
 */
export function summarizeEnrollmentAttendance(input: EnrollmentAttendanceInput) {
  let attendedCount = 0;
  let excusedCount = 0;
  let recordedAbsentCount = 0;
  for (const status of input.statuses) {
    if (countsAsAttended(status)) attendedCount += 1;
    else if (isExcusedStatus(status)) excusedCount += 1;
    else recordedAbsentCount += 1;
  }
  const missingCount = Math.max(0, input.closedSessionCount - input.statuses.length);
  const unexcusedCount = recordedAbsentCount + missingCount;

  const ydo = input.ydo?.ydoPeriodId ? ydoAbsenceTotals(unexcusedCount, input.ydo) : undefined;
  const absentCount = ydo?.total ?? unexcusedCount;
  const attendanceRate =
    input.closedSessionCount > 0 ? Math.round((attendedCount / input.closedSessionCount) * 100) : 100;

  return {
    totalSessions: input.closedSessionCount,
    attendedCount,
    excusedCount,
    /** Bu dersteki mazeretsiz devamsızlık (YDO'da bu shuffle'daki ham saat). */
    unexcusedCount,
    /** Sınıra sayılan devamsızlık (YDO'da devreden dahil toplam). */
    absentCount,
    ydo,
    attendanceRate,
    ...calculateAbsenceLimitStatus(absentCount, input.limit, input.isMandatory),
  };
}

export type EnrollmentAttendanceSummary = ReturnType<typeof summarizeEnrollmentAttendance>;
