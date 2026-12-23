import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import QRCode from "qrcode";
import { beforeAll, describe, expect, it } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";

/** Yoklama bağlantısı uzunluğunda (yaklaşık 370 karakter) yoğun bir QR. */
const PAYLOAD = `https://ornek.edu.tr/tara?token=${"aB3dE5fG7h".repeat(12)}.${"kL9mN1pQ2r".repeat(12)}.${"sT4uV6wX8y".repeat(4)}&courseId=ders123`;

/** QR'ı dikey ekseninde `degrees` kadar çevrilmiş gibi perspektifle çizer (3x3 örnekleme). */
function renderTilted(degrees: number) {
  const { modules } = QRCode.create(PAYLOAD, { errorCorrectionLevel: "M" });
  const width = 1280;
  const height = 720;
  const size = 640;
  const distance = size * 2.5;
  const cells = modules.size + 8;
  const angle = (degrees * Math.PI) / 180;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const sample = (px: number, py: number) => {
    const sx = px - width / 2;
    const sy = py - height / 2;
    const x = (sx * distance) / (distance * Math.cos(angle) - sx * Math.sin(angle));
    const y = (sy * (distance + x * Math.sin(angle))) / distance;
    const col = Math.floor((x / size + 0.5) * cells);
    const row = Math.floor((y / size + 0.5) * cells);
    if (col < 0 || row < 0 || col >= cells || row >= cells) return 110;
    const inside = col >= 4 && row >= 4 && col < cells - 4 && row < cells - 4;
    return inside && modules.get(row - 4, col - 4) ? 30 : 220;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (const dy of [0.17, 0.5, 0.83]) for (const dx of [0.17, 0.5, 0.83]) sum += sample(x + dx, y + dy);
      data.fill(sum / 9, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  }
  return { data, width, height, colorSpace: "srgb" } as ImageData;
}

describe("açılı QR okuma", () => {
  beforeAll(async () => {
    const file = readFileSync(createRequire(import.meta.url).resolve("zxing-wasm/reader/zxing_reader.wasm"));
    await prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(file).buffer }, fireImmediately: true });
  });

  it.each([0, 30, 45, 60])("%i° eğik yoklama kodunu okur", async (degrees) => {
    const [found] = await readBarcodes(renderTilted(degrees), { formats: ["QRCode"], tryHarder: true, maxNumberOfSymbols: 1 });
    expect(found?.text).toBe(PAYLOAD);
  });
});
