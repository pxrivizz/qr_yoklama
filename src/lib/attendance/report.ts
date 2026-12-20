import type { AttendanceStatus } from "@/generated/prisma/enums";
import { summarizeEnrollmentAttendance } from "@/lib/attendance/enrollment-summary";
import { ydoAbsenceTotals } from "@/lib/ydo/absence";

type ReportSession = {
  id: string;
  slotType: "WEEKLY" | "CALENDAR_PERIOD";
  weekNumber: number | null;
  sessionIndexInWeek: number | null;
  sessionDate: Date | null;
  lessonPeriod: number | null;
  startedAt: Date;
  createdBy: "SYSTEM_QR" | "TEACHER_MANUAL";
  records: Array<{
    enrollmentId: string;
    status: AttendanceStatus;
    recordedAt: Date;
    ipAddress: string | null;
    deviceFingerprintHash: string | null;
  }>;
};

type ReportEnrollment = {
  id: string;
  fullNameOnList: string;
  schoolNumberOnList: string;
  isMandatory: boolean;
  ydoPeriodId?: string | null;
  ydoCarriedHours?: number | null;
  ydoCarriedOverride?: number | null;
  ydoLocalAdjustment?: number;
  matchedUser?: {
    image: string | null;
  } | null;
};

export type StudentAttendanceReportRow = ReportEnrollment & {
  statuses: AttendanceStatus[];
  recordDetails: Array<{
    recordedAt: Date;
    ipAddress: string | null;
    deviceFingerprintHash: string | null;
  } | null>;
  presentCount: number;
  absentCount: number;
  ydo?: ReturnType<typeof ydoAbsenceTotals>;
  attendanceRate: number;
  alert: boolean;
};

export function buildStudentAttendanceRows(
  sessions: ReportSession[],
  enrollments: ReportEnrollment[],
  mandatoryAlertLimit: number | null,
): StudentAttendanceReportRow[] {
  const recordsBySession = sessions.map(
    (session) => new Map(session.records.map((record) => [record.enrollmentId, record])),
  );

  return enrollments.map((enrollment) => {
    const statuses = recordsBySession.map(
      (records) => records.get(enrollment.id)?.status ?? ("ABSENT" as const),
    );
    const recordDetails = recordsBySession.map((records) => {
      const record = records.get(enrollment.id);
      return record
        ? {
            recordedAt: record.recordedAt,
            ipAddress: record.ipAddress,
            deviceFingerprintHash: record.deviceFingerprintHash,
          }
        : null;
    });
    const summary = summarizeEnrollmentAttendance({
      closedSessionCount: sessions.length,
      statuses,
      isMandatory: enrollment.isMandatory,
      limit: mandatoryAlertLimit,
      ydo: enrollment,
    });

    return {
      ...enrollment,
      statuses,
      recordDetails,
      presentCount: summary.attendedCount,
      absentCount: summary.absentCount,
      ydo: summary.ydo,
      attendanceRate: summary.attendanceRate,
      alert: summary.isFailed,
    };
  });
}
