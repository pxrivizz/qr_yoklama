import { describe, expect, it, vi } from "vitest";
import {
  enableContinuousFocus,
  openAttendanceCameraStream,
  setCameraTorch,
  setCameraZoom,
} from "./qr-scanner-engine";

describe("kamera ayarları", () => {
  it("flaş açılınca yakınlaştırma ve odak ayarı korunur", async () => {
    const applyConstraints = vi.fn().mockResolvedValue(undefined);
    const track = { applyConstraints, getCapabilities: () => ({ focusMode: ["manual", "continuous"] }) };
    const stream = { getVideoTracks: () => [track] } as unknown as MediaStream;

    expect(await enableContinuousFocus(stream)).toBe(true);
    await setCameraZoom(stream, 2);
    await setCameraTorch(stream, true);

    expect(applyConstraints).toHaveBeenLastCalledWith({
      advanced: [{ focusMode: "continuous" }, { zoom: 2 }, { torch: true }],
    });
  });

  it("odak ayarı desteklenmiyorsa kameraya dokunmaz", async () => {
    const applyConstraints = vi.fn();
    const track = { applyConstraints, getCapabilities: () => ({}) };
    expect(await enableContinuousFocus({ getVideoTracks: () => [track] } as unknown as MediaStream)).toBe(false);
    expect(applyConstraints).not.toHaveBeenCalled();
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
