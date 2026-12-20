import { describe, expect, it } from "vitest";

import { ydoAbsenceTotals, ydoPhaseLabel, ydoWeekNumber } from "./absence";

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

  it("üç etabın (2 shuffle) hafta numaralarını 8 haftalık dilimlere göre üretir", () => {
    expect(ydoWeekNumber(1, new Date("2026-09-28"), new Date("2026-09-28"))).toBe(1);
    expect(ydoWeekNumber(1, new Date("2026-09-28"), new Date("2026-11-16"))).toBe(8);
    expect(ydoWeekNumber(2, new Date("2026-11-23"), new Date("2026-11-23"))).toBe(9);
    expect(ydoWeekNumber(3, new Date("2027-01-18"), new Date("2027-01-18"))).toBe(17);
  });

  it("etap etiketlerini döndürür", () => {
    expect(ydoPhaseLabel(1)).toBe("1. Etap");
    expect(ydoPhaseLabel(2)).toBe("2. Etap (1. Shuffle)");
    expect(ydoPhaseLabel(3)).toBe("3. Etap (2. Shuffle)");
  });
});
