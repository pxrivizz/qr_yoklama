import { describe, expect, it } from "vitest";

import { isYdoWeekInPhase, ydoAbsenceTotals, ydoBlockRange, ydoPhaseLabel, ydoWeekNumber } from "./absence";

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
  });

  it("shuffle aralıklarını dönem tarihlerinden hesaplar", () => {
    const period = { startsOn: "2026-09-28", endsOn: "2027-02-05" };
    const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
    expect(ydoBlockRange(period, 1)).toEqual({
      startsOn: day("2026-09-28"),
      endsBefore: day("2026-11-23"),
      weeks: 8,
      isEmpty: false,
    });
    expect(ydoBlockRange(period, 2)).toEqual({
      startsOn: day("2026-11-23"),
      endsBefore: day("2027-02-06"),
      weeks: 11,
      isEmpty: false,
    });
    expect(ydoBlockRange({ startsOn: day("2026-09-28"), endsOn: day("2026-11-10") }, 1).endsBefore).toEqual(day("2026-11-11"));
    expect(ydoBlockRange({ startsOn: "2026-09-28", endsOn: "2026-11-10" }, 2).isEmpty).toBe(true);
  });
});
