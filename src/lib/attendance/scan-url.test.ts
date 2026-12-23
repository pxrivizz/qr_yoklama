import QRCode from "qrcode";
import { describe, expect, it } from "vitest";

import { issueQrToken, qrTokenRefreshAt } from "./qr-token";
import { buildAttendanceScanUrl, parseAttendanceScanUrl } from "./scan-url";

const CODE = "7K3M9QXW2RT5HJ8NPC4V";

describe("yoklama QR bağlantısı", () => {
  it("kısa ve büyük harfli bağlantı üretir", () => {
    expect(buildAttendanceScanUrl("https://dersdevam.com.tr/", CODE)).toBe(`HTTPS://DERSDEVAM.COM.TR/T/${CODE}`);
  });

  it("QR en fazla 29x29 kare olur", () => {
    const { modules } = QRCode.create(buildAttendanceScanUrl("https://dersdevam.com.tr", CODE), { errorCorrectionLevel: "Q" });
    expect(modules.size).toBeLessThanOrEqual(29);
  });

  it("bağlantıdan kodu harf büyüklüğüne bakmadan çıkarır", () => {
    expect(parseAttendanceScanUrl(`HTTPS://DERSDEVAM.COM.TR/T/${CODE}`)).toBe(CODE);
    expect(parseAttendanceScanUrl(`  http://localhost:3000/t/${CODE.toLowerCase()}\n`)).toBe(CODE);
  });

  it("yoklama kodu olmayan metinleri reddeder", () => {
    for (const value of ["", "merhaba", CODE, "https://google.com/search?q=test", "https://dersdevam.com.tr/T/KISA", `https://dersdevam.com.tr/T/${CODE}X`]) {
      expect(parseAttendanceScanUrl(value)).toBeNull();
    }
  });
});

describe("QR kodu", () => {
  it("60 saniye geçerlidir, tahtada 40 saniyede yenilenir ve bağlantıdan geri okunur", () => {
    const now = new Date("2026-08-11T10:00:00.000Z");
    const issued = issueQrToken(now);
    expect(issued.expiresAt.getTime() - now.getTime()).toBe(60_000);
    expect(qrTokenRefreshAt(issued.expiresAt).getTime() - now.getTime()).toBe(40_000);
    expect(issued.nonceHash).toHaveLength(64);
    expect(parseAttendanceScanUrl(buildAttendanceScanUrl("https://dersdevam.com.tr", issued.token))).toBe(issued.token);
  });

  it("her seferinde farklı kod üretir", () => {
    expect(new Set(Array.from({ length: 500 }, () => issueQrToken().token)).size).toBe(500);
  });
});
