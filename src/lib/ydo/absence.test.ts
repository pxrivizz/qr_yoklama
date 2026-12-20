import { describe, expect, it } from "vitest";

import { isYdoWeekInPhase, suggestedYdoStart, ydoAbsenceTotals, ydoPhaseLabel, ydoWeekNumber } from "./absence";

describe("YDO devamsızlık hesapları ve hafta numaraları", () => {
  it("devreden, yerel düzeltme ve toplam ders saatini hesaplar", () => {
    expect(ydoAbsenceTotals(4, { ydoCarriedHours: 6, ydoLocalAdjustment: 0 })).toEqual({
      carried: 6,
      local: 4,
      total: 10,
    });
    expect(
      ydoAbsenceTotals(4, { ydoCarriedHours: 6, ydoCarriedOverride: 2, ydoLocalAdjustment: -1 }),
    ).toEqual({
      carried: 2,
      local: 3,
      total: 5,
    });
    expect(ydoAbsenceTotals(1, { ydoLocalAdjustment: -5 })).toEqual({
      carried: 0,
      local: 0,
      total: 0,
    });
  });

  it("iki shuffle listesinin hafta numaralarını üretir; 2. liste dönem sonuna kadar sürer", () => {
    expect(ydoWeekNumber(1, new Date("2026-09-28"), new Date("2026-09-28"))).toBe(1);
    expect(ydoWeekNumber(1, new Date("2026-09-28"), new Date("2026-11-16"))).toBe(8);
    expect(ydoWeekNumber(2, new Date("2026-11-23"), new Date("2026-11-23"))).toBe(9);
    expect(ydoWeekNumber(2, new Date("2026-11-23"), new Date("2027-01-25"))).toBe(18);
    expect(isYdoWeekInPhase(1, 8)).toBe(true);
    expect(isYdoWeekInPhase(1, 9)).toBe(false);
    expect(isYdoWeekInPhase(2, 18)).toBe(true);
    expect(isYdoWeekInPhase(2, 8)).toBe(false);
  });

  it("shuffle etiketlerini ve önerilen başlangıç tarihini döndürür", () => {
    expect(ydoPhaseLabel(1)).toBe("1. Shuffle");
    expect(ydoPhaseLabel(2)).toBe("2. Shuffle");
    const period = { startsOn: "2026-09-28", phaseStarts: {} };
    expect(suggestedYdoStart(period, 1)).toBe("2026-09-28");
    expect(suggestedYdoStart(period, 2)).toBe("2026-11-23");
    expect(suggestedYdoStart({ startsOn: "2026-09-28", phaseStarts: { 1: "2026-10-05" } }, 2)).toBe("2026-11-30");
    expect(suggestedYdoStart({ startsOn: "2026-09-28", phaseStarts: { 2: "2026-12-07" } }, 2)).toBe("2026-12-07");
  });
});
