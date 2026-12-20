import { describe, expect, it } from "vitest";

import { ydoAbsenceTotals, ydoPhaseLabel } from "./absence";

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

  it("shuffle etiketlerini döndürür", () => {
    expect(ydoPhaseLabel(1)).toBe("1. Shuffle");
    expect(ydoPhaseLabel(2)).toBe("2. Shuffle");
  });
});
