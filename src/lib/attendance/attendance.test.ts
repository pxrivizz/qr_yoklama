import { describe, expect, it } from "vitest";

import { CAMPUS_EDUROAM_CIDR } from "@/lib/locations/campus-locations";
import { haversineDistanceMeters, isWithinAllowedRadius } from "./geo";
import { isIpAllowed } from "./ip";
import { calculateNextSessionSlot, calculatePlannedSessionCount } from "./schedule";
import { calculateAbsenceLimitStatus } from "./absence-limit";

describe("konum doğrulama", () => {
  const school = { latitude: 41.0082, longitude: 28.9784 };

  it("aynı konumu sıfır metre kabul eder", () => {
    expect(haversineDistanceMeters(school, school)).toBe(0);
  });

  it("yarıçap içindeki ve dışındaki konumları ayırır", () => {
    const nearby = { latitude: 41.0086, longitude: 28.9784 };
    const farAway = { latitude: 41.02, longitude: 28.9784 };

    expect(isWithinAllowedRadius(school, nearby, 100).allowed).toBe(true);
    expect(isWithinAllowedRadius(school, farAway, 100).allowed).toBe(false);
  });
});

describe("IP doğrulama", () => {
  it("kampüs eduroam aralığı okul adresini kabul, dış adresi reddeder", () => {
    expect(isIpAllowed("194.27.153.30", [CAMPUS_EDUROAM_CIDR])).toBe(true);
    expect(isIpAllowed("95.7.253.15", [CAMPUS_EDUROAM_CIDR])).toBe(false);
  });

  it("IPv4 CIDR aralığını doğrular", () => {
    expect(isIpAllowed("10.20.30.40", ["10.20.0.0/16"])).toBe(true);
    expect(isIpAllowed("10.21.30.40", ["10.20.0.0/16"])).toBe(false);
  });

  it("IPv6 aralığını ve IPv4-mapped adresleri destekler", () => {
    expect(isIpAllowed("2001:db8::10", ["2001:db8::/32"])).toBe(true);
    expect(isIpAllowed("::ffff:192.168.1.5", ["192.168.1.0/24"])).toBe(true);
  });

  it("bozuk adres veya boş whitelist için güvenli biçimde reddeder", () => {
    expect(isIpAllowed("gecersiz", ["10.0.0.0/8"])).toBe(false);
    expect(isIpAllowed("10.0.0.1", [])).toBe(false);
  });
});

describe("oturum planı", () => {
  it("planlanan toplam oturumu hesaplar", () => {
    expect(calculatePlannedSessionCount(3, 9)).toBe(27);
  });

  it("bir sonraki hafta ve sıra numarasını hesaplar", () => {
    expect(calculateNextSessionSlot(0, 3)).toEqual({
      weekNumber: 1,
      sessionIndexInWeek: 1,
    });
    expect(calculateNextSessionSlot(3, 3)).toEqual({
      weekNumber: 2,
      sessionIndexInWeek: 1,
    });
  });
});

describe("devamsızlık limiti durum kontrolleri", () => {
  it("zorunlu olmayan veya limitsiz derslerde devamsızlık kuralı işletilmez", () => {
    const res = calculateAbsenceLimitStatus(10, 4, false);
    expect(res.hasLimit).toBe(false);
    expect(res.isFailed).toBe(false);
    expect(res.isAtLimit).toBe(false);
  });

  it("sınırı aşan devamsızlıkta isFailed=true döner", () => {
    const res = calculateAbsenceLimitStatus(5, 4, true);
    expect(res.hasLimit).toBe(true);
    expect(res.isFailed).toBe(true);
    expect(res.remainingAllowance).toBe(0);
  });

  it("tam sınırda olan devamsızlıkta öğrenci kalır", () => {
    const res = calculateAbsenceLimitStatus(4, 4, true);
    expect(res.hasLimit).toBe(true);
    expect(res.isAtLimit).toBe(true);
    expect(res.isFailed).toBe(true);
    expect(res.remainingAllowance).toBe(0);
  });

  it("sınıra 1 kala isNearLimit=true döner", () => {
    const res = calculateAbsenceLimitStatus(3, 4, true);
    expect(res.hasLimit).toBe(true);
    expect(res.isNearLimit).toBe(true);
    expect(res.remainingAllowance).toBe(1);
  });

  it("güvenli bölgede kalan hak doğru hesaplanır", () => {
    const res = calculateAbsenceLimitStatus(1, 4, true);
    expect(res.hasLimit).toBe(true);
    expect(res.isFailed).toBe(false);
    expect(res.isAtLimit).toBe(false);
    expect(res.isNearLimit).toBe(false);
    expect(res.remainingAllowance).toBe(3);
  });
});

describe("Türkçe isim normalizasyonu", () => {
  it("büyük İ ve I harflerini tutarlı şekilde normalize eder", async () => {
    const { normalizePersonName } = await import("@/lib/students/name");
    expect(normalizePersonName("İSMAİL IŞIK")).toBe("ismail isik");
    expect(normalizePersonName("ismail ışık")).toBe("ismail isik");
    expect(normalizePersonName("ŞÜKRÜ ÇAĞLAYAN")).toBe("sukru caglayan");
  });
});
