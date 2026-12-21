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

  it("YDO kaydında devreden saati yıllık hakka ekler, yüzdeyi bu shuffle'dan hesaplar", () => {
    const summary = summarizeEnrollmentAttendance({
      closedSessionCount: 80,
      statuses: [...Array(76).fill("PRESENT"), ...Array(4).fill("ABSENT")],
      isMandatory: true,
      limit: 50,
      ydo: { ydoPhase: 1, ydoCarriedHours: 45, ydoLocalAdjustment: 0 },
    });
    expect(summary.ydo).toEqual({ carried: 45, local: 4, total: 49, yearlyLimit: 50, remaining: 1 });
    expect(summary).toMatchObject({ unexcusedCount: 4, absentCount: 49, attendanceRate: 95, isNearLimit: true });
  });

  it("hoca düzeltmelerini uygular", () => {
    const summary = summarizeEnrollmentAttendance({
      closedSessionCount: 10,
      statuses: Array(10).fill("ABSENT"),
      isMandatory: true,
      limit: 50,
      ydo: { ydoPhase: 1, ydoCarriedHours: 12, ydoCarriedOverride: 4, ydoLocalAdjustment: -2 },
    });
    expect(summary.ydo).toEqual({ carried: 4, local: 8, total: 12, yearlyLimit: 50, remaining: 38 });
  });

  it("0. Shuffle da YDO sayılır; yıllık hakkı bilinmeyen öğrencide sınır uyarısı vermez", () => {
    const first = summarizeEnrollmentAttendance({
      closedSessionCount: 3,
      statuses: ["ABSENT", "PRESENT", "PRESENT"],
      isMandatory: true,
      limit: 40,
      ydo: { ydoPhase: 0, ydoLocalAdjustment: 0 },
    });
    expect(first.ydo).toEqual({ carried: 0, local: 1, total: 1, yearlyLimit: 40, remaining: 39 });

    const unknown = summarizeEnrollmentAttendance({
      closedSessionCount: 2,
      statuses: [],
      isMandatory: true,
      limit: null,
      ydo: { ydoPhase: 2, ydoCarriedHours: 0, ydoLocalAdjustment: 0 },
    });
    expect(unknown.ydo).toMatchObject({ total: 2, yearlyLimit: null, remaining: null });
    expect(unknown.isFailed).toBe(false);
  });

  it("muaf öğrencide ve oturum yokken sınır uyarısı vermez", () => {
    const optional = summarizeEnrollmentAttendance({ closedSessionCount: 5, statuses: [], isMandatory: false, limit: 2 });
    expect(optional).toMatchObject({ absentCount: 5, hasLimit: false, isFailed: false, limitLevel: "none" });
    const empty = summarizeEnrollmentAttendance({ closedSessionCount: 0, statuses: [], isMandatory: true, limit: 2 });
    expect(empty).toMatchObject({ absentCount: 0, attendanceRate: 100, limitLevel: "safe" });
  });
});
