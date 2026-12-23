import { describe, expect, it } from "vitest";

import { createCourseSchema, updateCourseSchema } from "./schema";

const validCourse = {
  name: "Web Programlama",
  code: "web-101",
  schoolLat: 41.0082,
  schoolLng: 28.9784,
  allowedRadiusMeters: 100,
  allowedIpRanges: ["10.20.0.0/16", "2001:db8::/32"],
  weeklySessionCount: 3,
  totalWeeks: 9,
  attendanceMode: "STANDARD" as const,
  preparatoryDayPlans: [],
  mandatoryAlertLimit: 4,
};

describe("ders API sözleşmesi", () => {
  it("geçerli girdiyi normalize eder", () => {
    const parsed = createCourseSchema.parse(validCourse);
    expect(parsed.code).toBe("WEB-101");
    expect(parsed.allowedIpRanges).toEqual(["10.20.0.0/16", "2001:db8::/32"]);
  });

  it("boşluklu ve tek haneli ders kodlarını kabul eder", () => {
    const code = (value: string) => createCourseSchema.parse({ ...validCourse, code: value }).code;
    expect(code("Programme 3")).toBe("PROGRAMME 3");
    expect(code("  Programme \u00a0 3 ")).toBe("PROGRAMME 3");
    expect(code("3")).toBe("3");
    expect(code("03")).toBe("03");
    expect(code("YDB 1801/A")).toBe("YDB 1801/A");
    for (const value of ["", "   ", "-", "<b>", "A".repeat(41)]) expect(() => code(value)).toThrow();
  });

  it("şube kodunu normalize eder ve şubesiz eski istekleri kabul eder", () => {
    expect(createCourseSchema.parse({ ...validCourse, branchCode: " a-2 " }).branchCode).toBe("A-2");
    expect(createCourseSchema.parse({ ...validCourse, branchCode: "Programme 3" }).branchCode).toBe("PROGRAMME 3");
    expect(createCourseSchema.parse(validCourse).branchCode).toBeUndefined();
    expect(updateCourseSchema.parse({ name: "Yeni ders adı" })).not.toHaveProperty("branchCode");
    expect(() => updateCourseSchema.parse({ branchCode: "1 / 2" })).toThrow();
  });

  it("geçersiz CIDR ve koordinatları reddeder", () => {
    expect(() =>
      createCourseSchema.parse({
        ...validCourse,
        schoolLat: 120,
        allowedIpRanges: ["okul-wifi"],
      }),
    ).toThrow();
  });

  it("IP kısıtlaması kapalıyken boş aralık listesini kabul eder", () => {
    const parsed = createCourseSchema.parse({
      ...validCourse,
      allowedIpRanges: [],
    });

    expect(parsed.allowedIpRanges).toEqual([]);
  });

  it("yeni derste devamsızlık hakkını zorunlu tutar", () => {
    const withoutLimit: Partial<typeof validCourse> = { ...validCourse };
    delete withoutLimit.mandatoryAlertLimit;
    expect(() => createCourseSchema.parse(withoutLimit)).toThrow();
    expect(() => createCourseSchema.parse({ ...validCourse, mandatoryAlertLimit: null })).toThrow();
  });

  it("boş güncelleme isteğini reddeder", () => {
    expect(() => updateCourseSchema.parse({})).toThrow();
  });

  it("fakülte dersinde gün ve saat dilimlerini doğrular", () => {
    const parsed = createCourseSchema.parse({
      ...validCourse,
      scheduleSlots: [{ weekday: 2, startTime: "09:30", endTime: "11:20" }],
    });
    expect(parsed.scheduleSlots).toEqual([{ weekday: 2, startTime: "09:30", endTime: "11:20" }]);
    expect(() =>
      createCourseSchema.parse({
        ...validCourse,
        scheduleSlots: [{ weekday: 2, startTime: "11:30", endTime: "09:30" }],
      }),
    ).toThrow();
  });

  it("hazırlık sınıfında günlere göre ders sayısı ister", () => {
    const preparatoryDayPlans = [
      { weekday: 1, lessonCount: 8 },
      { weekday: 2, lessonCount: 6 },
      { weekday: 3, lessonCount: 8 },
      { weekday: 4, lessonCount: 4 },
      { weekday: 5, lessonCount: 7 },
    ];
    expect(createCourseSchema.parse({
      ...validCourse,
      attendanceMode: "PREPARATORY",
      weeklySessionCount: 33,
      preparatoryDayPlans,
    }).preparatoryDayPlans).toEqual(preparatoryDayPlans);
    expect(() => createCourseSchema.parse({
      ...validCourse,
      attendanceMode: "PREPARATORY",
      preparatoryDayPlans: [],
    })).toThrow();
  });
});
