import { describe, expect, it } from "vitest";

import {
  geolocationErrorMessage,
  isBrowserPermissionDenied,
  isGeolocationPermissionDenied,
} from "./geolocation-error";

describe("konum izin hataları", () => {
  it.each([
    [1, "Konum izni verilmedi"],
    [2, "Telefon konumunuzu belirleyemedi"],
    [3, "Konum alınırken süre doldu"],
  ])("%s kodu için eyleme dönük mesaj üretir", (code, expected) => {
    expect(geolocationErrorMessage({ code })).toContain(expected);
  });

  it("bilinmeyen hatada genel yönlendirme gösterir", () => {
    expect(geolocationErrorMessage(new Error("unknown"))).toContain("site iznini");
  });

  it("kalıcı olarak reddedilen konum iznini ayırt eder", () => {
    expect(isGeolocationPermissionDenied({ code: 1 })).toBe(true);
    expect(isGeolocationPermissionDenied({ code: 2 })).toBe(false);
  });

  it("tarayıcının reddettiği kamera iznini ayırt eder", () => {
    expect(isBrowserPermissionDenied(new DOMException("Permission denied", "NotAllowedError"))).toBe(true);
    expect(isBrowserPermissionDenied(new DOMException("Camera missing", "NotFoundError"))).toBe(false);
  });
});
