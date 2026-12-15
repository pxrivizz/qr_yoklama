import { describe, expect, it, vi } from "vitest";
import {
  extractAttendanceQrFromRaw,
  extractTokenFromQrRaw,
  openAttendanceCameraStream,
} from "./qr-scanner-engine";

describe("extractAttendanceQrFromRaw", () => {
  it("QR bağlantısından token ve ders kimliğini birlikte çıkarır", () => {
    expect(
      extractAttendanceQrFromRaw(
        "https://dersdevam.com.tr/tara?token=header.payload.signature&courseId=course-123",
      ),
    ).toEqual({ token: "header.payload.signature", courseId: "course-123" });
  });

  it("ders kimliği olmayan ham tokenı geriye uyumlu olarak ayrıştırır", () => {
    expect(extractAttendanceQrFromRaw("header.payload.signature")).toEqual({
      token: "header.payload.signature",
    });
  });
});

describe("extractTokenFromQrRaw", () => {
  it("extracts token query parameter from full URL", () => {
    const url = "https://okul-yoklama.edu.tr/tara?token=eyJhbGciOiJIUzI1NiJ9.test.sig";
    expect(extractTokenFromQrRaw(url)).toBe("eyJhbGciOiJIUzI1NiJ9.test.sig");
  });

  it("extracts token from localhost URL", () => {
    const url = "http://localhost:3000/tara?token=my-secret-token";
    expect(extractTokenFromQrRaw(url)).toBe("my-secret-token");
  });

  it("handles relative URL with token param", () => {
    const url = "/tara?token=sample-token-123";
    expect(extractTokenFromQrRaw(url)).toBe("sample-token-123");
  });

  it("extracts raw 3-part JWT if passed directly without URL", () => {
    const jwt = "header.payload.signature";
    expect(extractTokenFromQrRaw(jwt)).toBe("header.payload.signature");
  });

  it("returns empty string for invalid raw values", () => {
    expect(extractTokenFromQrRaw("")).toBe("");
    expect(extractTokenFromQrRaw("   ")).toBe("");
    expect(extractTokenFromQrRaw("hello world")).toBe("");
    expect(extractTokenFromQrRaw("https://google.com/search?q=test")).toBe("");
  });
});

describe("openAttendanceCameraStream", () => {
  it("yüksek çözünürlük kısıtı reddedildiğinde esnek arka kamera kısıtına düşer", async () => {
    const fakeStream = { id: "stream-1" } as MediaStream;
    const overconstrained = Object.assign(new Error("Overconstrained"), { name: "OverconstrainedError" });
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(overconstrained)
      .mockResolvedValueOnce(fakeStream);

    const stream = await openAttendanceCameraStream({ getUserMedia });
    expect(stream).toBe(fakeStream);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(getUserMedia).toHaveBeenNthCalledWith(2, { video: { facingMode: "environment" } });
  });

  it("kullanıcı izni açıkça reddettiğinde tekrar sormadan hatayı fırlatır", async () => {
    const denied = Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
    const getUserMedia = vi.fn().mockRejectedValueOnce(denied);

    await expect(openAttendanceCameraStream({ getUserMedia })).rejects.toBe(denied);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });
});
