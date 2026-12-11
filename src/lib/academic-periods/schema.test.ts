import { describe, expect, it } from "vitest";

import { academicPeriodInputSchema } from "./schema";

describe("academicPeriodInputSchema", () => {
  it("geçerli tarih aralığını kabul eder", () => {
    expect(academicPeriodInputSchema.parse({
      name: "2026-2027 Güz",
      startsOn: "2026-09-01",
      endsOn: "2027-01-31",
      isActive: true,
    })).toMatchObject({ name: "2026-2027 Güz", isActive: true });
  });

  it("bitiş tarihi başlangıçtan önceyse reddeder", () => {
    const result = academicPeriodInputSchema.safeParse({
      name: "Hatalı dönem",
      startsOn: "2027-02-01",
      endsOn: "2027-01-01",
      isActive: false,
    });
    expect(result.success).toBe(false);
  });
});
