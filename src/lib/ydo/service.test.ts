import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: {} }));

import type { Prisma } from "@/generated/prisma/client";
import { getYdoTransferRows, isCurrentYdoCourse, resolveYdoChain, YDO_NO_SOURCE_WARNING } from "./service";

function makeRecord(
  id: string,
  options: {
    phase?: number;
    courseId?: string;
    number?: string;
    source?: string;
    branch?: string;
    closed?: number;
    attended?: number;
    override?: number;
    limitOverride?: number;
    transferred?: boolean;
    createdAt?: string;
    courseLimit?: number | null;
    limitInherited?: boolean;
  } = {},
) {
  const phase = options.phase ?? 1;
  return {
    id,
    ydoPhase: phase,
    courseId: options.courseId ?? id,
    schoolNumberOnList: options.number ?? "260001",
    ydoSourceEnrollmentId: options.source ?? null,
    ydoCarriedHours: null,
    ydoCarriedOverride: options.override ?? null,
    ydoLocalAdjustment: 0,
    ydoYearlyLimitOverride: options.limitOverride ?? null,
    course: {
      branchCode: options.branch ?? "B1",
      ydoPhase: phase,
      mandatoryAlertLimit: options.courseLimit ?? null,
      ydoLimitInherited: options.limitInherited ?? false,
      _count: { attendanceSessions: options.closed ?? 8 },
    },
    createdAt: new Date(options.createdAt ?? `2026-0${phase + 1}-01T00:00:00Z`),
    _count: { attendanceRecords: options.attended ?? 2, ydoDerivedEnrollments: options.transferred ? 1 : 0 },
  };
}

describe("YDO yıllık 4 shuffle aktarımı", () => {
  it("önceki shuffle'dan saat devreder; aynı shuffle'da çift kaydı engeller; kaynaksız öğrenciyi uyarıyla kabul eder", async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([
        makeRecord("phase2_dup", { phase: 2, number: "260002", courseId: "c-dup" }),
        makeRecord("phase1_ali", { phase: 1, number: "260001", branch: "A1", closed: 8, attended: 2 }),
        makeRecord("phase0_ece", { phase: 0, number: "260004", branch: "A2", closed: 6, attended: 2 }),
      ])
      .mockResolvedValue([]);

    const db = { enrollment: { findMany } } as unknown as Prisma.TransactionClient;
    const transfers = await getYdoTransferRows(db, { ydoPhase: 2 }, ["260001", "260002", "260003", "260004"]);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.not.objectContaining({ ydoPeriodId: expect.anything() }),
      }),
    );
    // Ali: 1. Shuffle'da 6 saat devamsızlık → 2. Shuffle'a 6 saat devreder
    expect(transfers.get("260001")).toMatchObject({
      hours: 6,
      branch: "A1",
      fromPhase: 1,
      sourceId: "phase1_ali",
      error: null,
      warning: null,
    });
    expect(transfers.get("260002")?.error).toContain("başka bir YDO");
    // 260003 önceki shuffle'larda yok: kabul edilir, uyarı taşır
    expect(transfers.get("260003")).toMatchObject({ hours: null, error: null, warning: YDO_NO_SOURCE_WARNING });
    // Ece 1. Shuffle'a hiç aktarılmamış; en son kaydı 0. Shuffle'dan devreder
    expect(transfers.get("260004")).toMatchObject({ hours: 4, branch: "A2", fromPhase: 0, error: null });
  });

  it("ileri shuffle'daki öğrenci önceki shuffle'a eklenemez; geçen yılın kayıtları bu yılı engellemez", async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([
        // 260001: bu yıl 2. Shuffle'da
        makeRecord("ali_2", { phase: 2, number: "260001", courseId: "c2" }),
        makeRecord("ali_0", { phase: 0, number: "260001", transferred: true }),
        // 260005: geçen yılın 3. Shuffle'ı güncel kaldı; bu yıl yeni 0. Shuffle'da
        makeRecord("veli_old3", { phase: 3, number: "260005", createdAt: "2025-12-01T00:00:00Z" }),
        makeRecord("veli_0", { phase: 0, number: "260005", createdAt: "2026-09-28T00:00:00Z", closed: 4, attended: 3 }),
      ])
      .mockResolvedValue([]);
    const db = { enrollment: { findMany } } as unknown as Prisma.TransactionClient;
    const transfers = await getYdoTransferRows(db, { ydoPhase: 1 }, ["260001", "260005"]);

    expect(transfers.get("260001")?.error).toContain("2. Shuffle listesinde kayıtlı");
    expect(transfers.get("260005")).toMatchObject({ sourceId: "veli_0", fromPhase: 0, hours: 1, error: null });
  });

  it("0. Shuffle'da aktarım ve uyarı yoktur", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const db = { enrollment: { findMany } } as unknown as Prisma.TransactionClient;
    const transfers = await getYdoTransferRows(db, { ydoPhase: 0 }, ["260001"]);
    expect(transfers.get("260001")).toMatchObject({ sourceId: null, error: null, warning: null });
  });

  it("devreden saati ve yıllık hakkı 0. Shuffle'a kadar zincirden çözer", async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([makeRecord("s2", { phase: 2, source: "s1", closed: 4, attended: 1 })])
      .mockResolvedValueOnce([makeRecord("s1", { phase: 1, source: "s0", closed: 8, attended: 3 })])
      .mockResolvedValueOnce([makeRecord("s0", { phase: 0, closed: 10, attended: 8, courseLimit: 50 })]);
    const db = { enrollment: { findMany } } as unknown as Prisma.TransactionClient;

    const chain = await resolveYdoChain(db, [{ ydoSourceEnrollmentId: "s2" }]);
    // 0. Shuffle (2) + 1. Shuffle (5) + 2. Shuffle (3) = 10
    expect(chain.carried({ ydoSourceEnrollmentId: "s2" })).toBe(10);
    expect(chain.carried({ ydoSourceEnrollmentId: "s2", ydoCarriedOverride: 0 })).toBe(0);
    expect(chain.yearlyLimit({ ydoSourceEnrollmentId: "s2" }, { ydoPhase: 3, mandatoryAlertLimit: null, ydoLimitInherited: false })).toBe(50);
  });

  it("kaynaksız öğrencide yıllık hak elle girilen değerdir; yoksa bilinmez", async () => {
    const db = { enrollment: { findMany: vi.fn().mockResolvedValue([]) } } as unknown as Prisma.TransactionClient;
    const chain = await resolveYdoChain(db, []);
    const later = { ydoPhase: 2, mandatoryAlertLimit: null, ydoLimitInherited: false };
    expect(chain.yearlyLimit({ ydoYearlyLimitOverride: 40 }, later)).toBe(40);
    expect(chain.yearlyLimit({}, later)).toBeNull();
    expect(chain.yearlyLimit({}, { ydoPhase: 0, mandatoryAlertLimit: 60, ydoLimitInherited: false })).toBe(60);
  });

  it("yıllık hak sırası: öğrenciye özel → hocanın girdiği → önceki shuffle → dokunulmamış ders hakkı", async () => {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([makeRecord("s1", { phase: 1, source: "s0", courseLimit: 50, limitInherited: true })])
      .mockResolvedValueOnce([makeRecord("s0", { phase: 0, courseLimit: 40 })]);
    const db = { enrollment: { findMany } } as unknown as Prisma.TransactionClient;
    const chain = await resolveYdoChain(db, [{ ydoSourceEnrollmentId: "s1" }]);
    const linked = { ydoSourceEnrollmentId: "s1" };
    const untouched = { mandatoryAlertLimit: 50, ydoLimitInherited: true };
    const changed = { mandatoryAlertLimit: 60, ydoLimitInherited: false };

    expect(chain.yearlyLimit(linked, untouched)).toBe(40);
    expect(chain.yearlyLimit({}, untouched)).toBe(50);
    expect(chain.yearlyLimit(linked, changed)).toBe(60);
    expect(chain.yearlyLimit({ ...linked, ydoYearlyLimitOverride: 30 }, changed)).toBe(30);
  });

  it("derste kayıtlı öğrencide elle girilen saati ve sistemin hesabını ayrı verir", async () => {
    const same = makeRecord("e2", { phase: 2, courseId: "c2", source: "s1", override: 9 });
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([same])
      .mockResolvedValueOnce([makeRecord("s1", { phase: 1, closed: 8, attended: 3, courseLimit: 50 })]);
    const db = { enrollment: { findMany } } as unknown as Prisma.TransactionClient;
    const transfers = await getYdoTransferRows(db, { ydoPhase: 2 }, ["260001"], "c2");
    expect(transfers.get("260001")).toMatchObject({
      hours: 9, systemHours: 5, isEnrolled: true, yearlyLimit: 50, warning: null,
    });
  });

  it("öğrencileri sonraki shuffle'a aktarılmış ders güncel sayılmaz", () => {
    expect(isCurrentYdoCourse({ ydoPhase: 0, transferredEnrollmentCount: 18 })).toBe(false);
    expect(isCurrentYdoCourse({ ydoPhase: 0, transferredEnrollmentCount: 0 })).toBe(true);
    expect(isCurrentYdoCourse({ ydoPhase: null, transferredEnrollmentCount: 3 })).toBe(true);
  });
});
