import { describe, expect, it } from "vitest";

import { isYdoPhase, ydoAbsenceTotals, ydoPhaseLabel, ydoPhaseLongLabel } from "./absence";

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

  it("dört shuffle etiketini döndürür; 0. Shuffle da YDO sayılır", () => {
    expect(ydoPhaseLongLabel(0)).toBe("0. Shuffle (Yıl Başlangıcı)");
    expect([0, 1, 2, 3].map(ydoPhaseLabel)).toEqual(["0. Shuffle", "1. Shuffle", "2. Shuffle", "3. Shuffle"]);
    expect(isYdoPhase(0)).toBe(true);
    expect(isYdoPhase(null)).toBe(false);
  });
});
