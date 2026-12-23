import { describe, expect, it } from "vitest";

import { courseLimitIssue } from "@/lib/courses/schema";
import { getYdoCarriedEntries } from "@/lib/enrollments/upload";
import { summarizeYearlyLimits } from "./absence";
import { carryEntries, carryFieldState, setCarryEdit } from "./carry-edits";

const transfer = (hours: number | null, systemHours = hours) => ({
  hours, systemHours, branch: null, fromPhase: null, warning: hours === null ? "Kayıt yok" : null,
});
const row = (schoolNumber: string, hours: number | null, systemHours = hours) => ({
  schoolNumber, errors: [] as string[], transfer: transfer(hours, systemHours),
});

describe("devreden saat düzenleme", () => {
  it("sistem değeri dolu, kaydı olmayan 0 gelir", () => {
    expect(carryFieldState(transfer(16), undefined)).toMatchObject({ value: "16", isManual: false });
    expect(carryFieldState(transfer(null), undefined)).toMatchObject({ value: "0", isManual: false });
    expect(carryFieldState(transfer(9, 5), undefined)).toMatchObject({ value: "9", system: "5", isManual: true });
  });

  it("yalnız değişen satırları gönderir; sistem değerine dönüş null olur", () => {
    const rows = [row("1", 16), row("2", null), row("3", 9, 5), row("4", 3)];
    let edits = setCarryEdit({}, "1", rows[0].transfer, "20");
    edits = setCarryEdit(edits, "2", rows[1].transfer, "8");
    edits = setCarryEdit(edits, "3", rows[2].transfer, "5");
    edits = setCarryEdit(setCarryEdit(edits, "4", rows[3].transfer, "7"), "4", rows[3].transfer, "3");
    expect(carryEntries(rows, edits)).toEqual({ entries: { "1": 20, "2": 8, "3": null }, invalid: 0 });
  });

  it("boş, eksi ve ondalık değer geçersizdir", () => {
    for (const value of ["", "-1", "1.5", "5001"]) {
      expect(carryEntries([row("1", 2)], { "1": value })).toEqual({ entries: {}, invalid: 1 });
    }
  });

  it("sunucu aralık dışı ve bozuk girdiyi reddeder", () => {
    const form = (carried?: string) => {
      const data = new FormData();
      if (carried !== undefined) data.set("carried", carried);
      return data;
    };
    expect(getYdoCarriedEntries(form())).toBeUndefined();
    expect(getYdoCarriedEntries(form('{"1":5,"2":null}'))).toEqual({ "1": 5, "2": null });
    for (const raw of ["{", '{"1":-1}', '{"1":5001}', '{"1":1.5}', "[]", '{"1":"5"}']) {
      expect(() => getYdoCarriedEntries(form(raw))).toThrow("Devreden saatler");
    }
  });
});

describe("yıllık hak", () => {
  it("en yaygın hakkı önerir", () => {
    expect(summarizeYearlyLimits([40, 50, null, 50])).toEqual({
      suggested: 50, distribution: [{ limit: 50, count: 2 }, { limit: 40, count: 1 }],
    });
    expect(summarizeYearlyLimits([null]).suggested).toBeNull();
  });

  it("her shuffle'da 1–500 arası zorunludur", () => {
    for (const phase of [0, 1, 2, 3]) {
      expect(courseLimitIssue(500, phase)).toBeNull();
      expect(courseLimitIssue(null, phase)).toContain("Yıllık");
      expect(courseLimitIssue(501, phase)).toContain("500");
    }
    expect(courseLimitIssue(101, null)).toContain("100");
  });
});
