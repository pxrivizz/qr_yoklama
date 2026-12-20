import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: {} }));

import type { Prisma } from "@/generated/prisma/client";
import { getYdoBlockFields, getYdoTransferRows, isInYdoDateRange, resolveYdoCarry } from "./service";

function makeRecord(
  id: string,
  options: {
    periodId?: string;
    phase?: number;
    courseId?: string;
    number?: string;
    source?: string;
    branch?: string;
    closed?: number;
    attended?: number;
    override?: number;
  } = {},
) {
  return {
    id,
    ydoPeriodId: options.periodId ?? "period-guz",
    ydoPhase: options.phase ?? 1,
    courseId: options.courseId ?? id,
    schoolNumberOnList: options.number ?? "260001",
    ydoSourceEnrollmentId: options.source ?? null,
    ydoCarriedHours: null,
    ydoCarriedOverride: options.override ?? null,
    ydoLocalAdjustment: 0,
    course: {
      branchCode: options.branch ?? "B1",
      _count: { attendanceSessions: options.closed ?? 8 },
    },
    _count: { attendanceRecords: options.attended ?? 2 },
  };
}

describe("YDO dönem bazlı 3 etap (2 shuffle) aktarımı", () => {
  it("aynı dönem içinde 1. etaptan 2. etaba ve 2. etaptan 3. etaba saat devreder, aynı etapta çift kaydı engeller", async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([
        makeRecord("phase3_dup", { phase: 3, number: "260002", courseId: "c-dup" }),
        makeRecord("phase2_ali", { phase: 2, number: "260001", source: "phase1_ali", branch: "B2", closed: 5, attended: 2 }),
        makeRecord("phase1_skip", { phase: 1, number: "260004", branch: "A1", closed: 6, attended: 2 }),
      ])
      .mockResolvedValueOnce([
        makeRecord("phase1_ali", { phase: 1, number: "260001", branch: "A1", closed: 8, attended: 2 }),
      ]);

    const db = { enrollment: { findMany } } as unknown as Prisma.TransactionClient;
    const block = {
      academicPeriodId: "period-guz",
      ydoPhase: 3,
      ydoStartsOn: new Date("2027-01-18"),
    };

    const transfers = await getYdoTransferRows(db, block, ["260001", "260002", "260003", "260004"]);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ ydoPeriodId: "period-guz" }),
      }),
    );
    // Ali: Etap 1'de 6 saat + Etap 2'de 3 saat = Etap 3'e 9 saat devreder
    expect(transfers.get("260001")).toMatchObject({
      hours: 9,
      branch: "B2",
      fromPhase: 2,
      sourceId: "phase2_ali",
      error: null,
    });
    // 260002 zaten 3. etapta başka bir derste kayıtlı
    expect(transfers.get("260002")?.error).toContain("başka bir YDO");
    // 260003 daha önce hiç sistemde yoktu
    expect(transfers.get("260003")).toMatchObject({ hours: null, error: null });
    // 260004 2. etap hocası sistemde olmadığı için doğrudan 1. etaptan 4 saat devralır
    expect(transfers.get("260004")).toMatchObject({
      hours: 4,
      branch: "A1",
      fromPhase: 1,
      sourceId: "phase1_skip",
      error: null,
    });
  });

  it("üç etaplı zincirde geçmiş düzeltmeleri ve override sıfırlamasını doğru hesaplar", async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([makeRecord("etap2", { phase: 2, source: "etap1", closed: 4, attended: 1 })])
      .mockResolvedValueOnce([makeRecord("etap1", { phase: 1, closed: 8, attended: 3 })]);
    const db = { enrollment: { findMany } } as unknown as Prisma.TransactionClient;

    const getCarry = await resolveYdoCarry(db, [{ ydoSourceEnrollmentId: "etap2" }]);
    // Etap 1 (5) + Etap 2 (3) = 8
    expect(getCarry({ ydoSourceEnrollmentId: "etap2" })).toBe(8);
    expect(getCarry({ ydoSourceEnrollmentId: "etap2", ydoCarriedOverride: 0 })).toBe(0);
  });

  it("etap başlangıç tarihlerini 8 haftalık aralıklarla hesaplar ve önceki etap yoksa elle tarihi kabul eder", async () => {
    const period = {
      id: "period-guz",
      name: "2026-2027 Güz",
      startsOn: new Date("2026-09-28"),
      endsOn: new Date("2027-01-30"),
    };
    const dbWithPhase1 = {
      academicPeriod: { findFirst: vi.fn().mockResolvedValue(period), findUnique: vi.fn().mockResolvedValue(period) },
      course: {
        findMany: vi.fn().mockResolvedValue([
          { ydoPhase: 1, ydoStartsOn: new Date("2026-09-28") },
        ]),
      },
    } as unknown as Prisma.TransactionClient;

    const second = await getYdoBlockFields(dbWithPhase1, { phase: 2 });
    expect(second.ydoStartsOn).toEqual(new Date("2026-11-23"));
    expect(second.ydoEndsOn).toEqual(new Date("2027-01-18"));

    const third = await getYdoBlockFields(dbWithPhase1, { phase: 3 });
    expect(third.ydoStartsOn).toEqual(new Date("2027-01-18"));
    expect(third.ydoEndsOn).toEqual(new Date("2027-03-15"));

    expect(isInYdoDateRange({ ydoEndsOn: second.ydoStartsOn }, second.ydoStartsOn)).toBe(false);
    expect(isInYdoDateRange(second, second.ydoStartsOn)).toBe(true);
    expect(isInYdoDateRange(second, second.ydoEndsOn)).toBe(false);

    // Sistemde 1. etap hiç kayıtlı değilse, hoca başlangıç tarihi seçerek doğrudan 2. etabı açabilir
    const dbEmpty = {
      academicPeriod: { findFirst: vi.fn().mockResolvedValue(period), findUnique: vi.fn().mockResolvedValue(period) },
      course: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as Prisma.TransactionClient;

    await expect(getYdoBlockFields(dbEmpty, { phase: 2 })).rejects.toMatchObject({
      code: "YDO_START_DATE_REQUIRED",
    });
    const manualSecond = await getYdoBlockFields(dbEmpty, { phase: 2, startsOn: "2026-11-23" });
    expect(manualSecond.ydoStartsOn).toEqual(new Date("2026-11-23"));
  });
});
