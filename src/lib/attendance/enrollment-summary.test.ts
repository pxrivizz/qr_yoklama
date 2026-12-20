import { describe, expect, it } from "vitest";

import { summarizeEnrollmentAttendance } from "./enrollment-summary";

describe("summarizeEnrollmentAttendance", () => {
  it("kaydı olmayan kapalı oturumu Yok sayar, mazeretliyi sınıra saymaz", () => {
    const summary = summarizeEnrollmentAttendance({
      closedSessionCount: 6,
      statuses: ["PRESENT", "LATE", "FLAGGED", "EXCUSED", "ABSENT"],
      isMandatory: true,
      limit: 3,
    });
    expect(summary).toMatchObject({
      attendedCount: 3,
      excusedCount: 1,
      unexcusedCount: 2,
      absentCount: 2,
      attendanceRate: 50,
      isFailed: false,
      isNearLimit: true,
      remainingAllowance: 1,
    });
    expect(summary.ydo).toBeUndefined();
  });

  it("YDO kaydında devreden saati sınıra ekler, yüzdeyi bu shuffle'dan hesaplar", () => {
    const summary = summarizeEnrollmentAttendance({
      closedSessionCount: 80,
      statuses: [...Array(76).fill("PRESENT"), ...Array(4).fill("ABSENT")],
      isMandatory: true,
      limit: 50,
      ydo: { ydoPeriodId: "guz", ydoCarriedHours: 45, ydoLocalAdjustment: 0 },
    });
    expect(summary.ydo).toEqual({ carried: 45, local: 4, total: 49 });
    expect(summary).toMatchObject({ unexcusedCount: 4, absentCount: 49, attendanceRate: 95, isNearLimit: true });
  });

  it("hoca düzeltmelerini uygular", () => {
    const summary = summarizeEnrollmentAttendance({
      closedSessionCount: 10,
      statuses: Array(10).fill("ABSENT"),
      isMandatory: true,
      limit: 50,
      ydo: { ydoPeriodId: "guz", ydoCarriedHours: 12, ydoCarriedOverride: 4, ydoLocalAdjustment: -2 },
    });
    expect(summary.ydo).toEqual({ carried: 4, local: 8, total: 12 });
  });

  it("muaf öğrencide ve oturum yokken sınır uyarısı vermez", () => {
    const optional = summarizeEnrollmentAttendance({ closedSessionCount: 5, statuses: [], isMandatory: false, limit: 2 });
    expect(optional).toMatchObject({ absentCount: 5, hasLimit: false, isFailed: false, limitLevel: "none" });
    const empty = summarizeEnrollmentAttendance({ closedSessionCount: 0, statuses: [], isMandatory: true, limit: 2 });
    expect(empty).toMatchObject({ absentCount: 0, attendanceRate: 100, limitLevel: "safe" });
  });
});
