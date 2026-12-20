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

describe("YDO dönem bazlı 2 shuffle aktarımı", () => {
  it("1. shuffle listesinden 2. shuffle listesine saat devreder, aynı shuffle'da çift kaydı engeller", async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([
        makeRecord("phase2_dup", { phase: 2, number: "260002", courseId: "c-dup" }),
        makeRecord("phase1_ali", { phase: 1, number: "260001", branch: "A1", closed: 8, attended: 2 }),
        makeRecord("phase1_ece", { phase: 1, number: "260004", branch: "A2", closed: 6, attended: 2 }),
      ])
      .mockResolvedValue([]);

    const db = { enrollment: { findMany } } as unknown as Prisma.TransactionClient;
    const block = {
      academicPeriodId: "period-guz",
      ydoPhase: 2,
      ydoStartsOn: new Date("2026-11-23"),
    };

    const transfers = await getYdoTransferRows(db, block, ["260001", "260002", "260003", "260004"]);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ ydoPeriodId: "period-guz" }),
      }),
    );
    // Ali: 1. shuffle listesinde 6 saat devamsızlık → 2. shuffle'a 6 saat devreder
    expect(transfers.get("260001")).toMatchObject({
      hours: 6,
      branch: "A1",
      fromPhase: 1,
      sourceId: "phase1_ali",
      error: null,
    });
    // 260002 zaten 2. shuffle'da başka bir derste kayıtlı
    expect(transfers.get("260002")?.error).toContain("başka bir YDO");
    // 260003 daha önce hiç sistemde yoktu
    expect(transfers.get("260003")).toMatchObject({ hours: null, error: null });
    expect(transfers.get("260004")).toMatchObject({ hours: 4, branch: "A2", fromPhase: 1, error: null });
  });

  it("devreden zincirde geçmiş düzeltmeleri ve override sıfırlamasını doğru hesaplar", async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([makeRecord("etap2", { phase: 2, source: "etap1", closed: 4, attended: 1 })])
      .mockResolvedValueOnce([makeRecord("etap1", { phase: 1, closed: 8, attended: 3 })]);
    const db = { enrollment: { findMany } } as unknown as Prisma.TransactionClient;

    const getCarry = await resolveYdoCarry(db, [{ ydoSourceEnrollmentId: "etap2" }]);
    // 1. liste (5) + 2. liste (3) = 8
    expect(getCarry({ ydoSourceEnrollmentId: "etap2" })).toBe(8);
    expect(getCarry({ ydoSourceEnrollmentId: "etap2", ydoCarriedOverride: 0 })).toBe(0);
  });

  it("2. shuffle'ı otomatik olarak 8 hafta sonra açar ve dönem sonuna kadar geçerli tutar", async () => {
    const period = {
      id: "period-guz",
      name: "2026-2027 Güz",
      startsOn: new Date("2026-09-28"),
      endsOn: new Date("2027-01-30"),
    };
    const dbWith = (blocks: { ydoPhase: number; ydoStartsOn: Date }[]) =>
      ({
        academicPeriod: { findFirst: vi.fn().mockResolvedValue(period), findUnique: vi.fn().mockResolvedValue(period) },
        course: { findMany: vi.fn().mockResolvedValue(blocks) },
      }) as unknown as Prisma.TransactionClient;

    const first = await getYdoBlockFields(dbWith([]), { phase: 1 });
    expect(first.ydoStartsOn).toEqual(new Date("2026-09-28"));
    expect(first.ydoEndsOn).toEqual(new Date("2026-11-23"));

    // 1. shuffle kayıtlı değilken bile 2. shuffle dönem başından 8 hafta sonra otomatik açılır
    const secondFromPeriod = await getYdoBlockFields(dbWith([]), { phase: 2 });
    expect(secondFromPeriod.ydoStartsOn).toEqual(new Date("2026-11-23"));
    expect(secondFromPeriod.ydoEndsOn).toEqual(new Date("2027-01-31"));

    // 1. shuffle farklı bir tarihte başladıysa 2. shuffle ondan 8 hafta sonra gelir
    const db = dbWith([{ ydoPhase: 1, ydoStartsOn: new Date("2026-10-05") }]);
    const second = await getYdoBlockFields(db, { phase: 2 });
    expect(second.ydoStartsOn).toEqual(new Date("2026-11-30"));

    expect(second.ydoEndsOn).toEqual(new Date("2027-01-31"));

    // 2. shuffle kayıtlıysa yeni şubeler aynı tarihi kullanır
    const recorded = await getYdoBlockFields(
      dbWith([
        { ydoPhase: 1, ydoStartsOn: new Date("2026-09-28") },
        { ydoPhase: 2, ydoStartsOn: new Date("2026-12-07") },
      ]),
      { phase: 2 },
    );
    expect(recorded.ydoStartsOn).toEqual(new Date("2026-12-07"));

    expect(isInYdoDateRange(second, second.ydoStartsOn)).toBe(true);
    expect(isInYdoDateRange(second, new Date("2027-01-30"))).toBe(true);
    expect(isInYdoDateRange(second, new Date("2027-01-31"))).toBe(false);

    // 2. shuffle kayıtlıyken yeni bir 1. shuffle dersi o tarihe kadar geçerli olur
    const withSecond = dbWith([{ ydoPhase: 2, ydoStartsOn: new Date("2026-12-07") }]);
    const lateFirst = await getYdoBlockFields(withSecond, { phase: 1 });
    expect(lateFirst.ydoEndsOn).toEqual(new Date("2026-12-07"));
  });
});
