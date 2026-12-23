import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import QRCode from "qrcode";
import { beforeAll, describe, expect, it } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";

import { buildAttendanceScanUrl } from "@/lib/attendance/scan-url";
import { SQUEEZE_ANGLES, squeezeTransform } from "@/lib/browser/qr-wasm-reader";

const URL_TEXT = buildAttendanceScanUrl("https://dersdevam.com.tr", "7K3M9QXW2RT5HJ8NPC4V");
const { modules } = QRCode.create(URL_TEXT, { errorCorrectionLevel: "Q" });

type Shot = { name: string; size: number; yaw?: number; pitch?: number; blur?: number };

/** Kodu `size` piksel genişliğinde, verilen açılarla perspektifli, bulanık ve parazitli çizer. */
function renderShot({ size, yaw = 0, pitch = 0, blur = 1 }: Shot) {
  const cells = modules.size + 8;
  const plane = (size * cells) / modules.size;
  const side = Math.ceil(size * 1.5) + 40;
  const distance = size * 4;
  const [a, b] = [(yaw * Math.PI) / 180, (pitch * Math.PI) / 180];
  const u = [Math.cos(a), 0, Math.sin(a)];
  const v = [-Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)];
  const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];

  const sample = (px: number, py: number) => {
    const ray = [px - side / 2, py - side / 2, distance];
    const t = (distance * normal[2]) / (ray[0] * normal[0] + ray[1] * normal[1] + ray[2] * normal[2]);
    const point = [ray[0] * t, ray[1] * t, distance * t - distance];
    const along = (axis: number[]) => point[0] * axis[0] + point[1] * axis[1] + point[2] * axis[2];
    const col = Math.floor((along(u) / plane + 0.5) * cells);
    const row = Math.floor((along(v) / plane + 0.5) * cells);
    if (col < 0 || row < 0 || col >= cells || row >= cells) return 110;
    const inside = col >= 4 && row >= 4 && col < cells - 4 && row < cells - 4;
    return inside && modules.get(row - 4, col - 4) ? 60 : 200;
  };

  let gray = new Float32Array(side * side);
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      let sum = 0;
      for (const dy of [0.17, 0.5, 0.83]) for (const dx of [0.17, 0.5, 0.83]) sum += sample(x + dx, y + dy);
      gray[y * side + x] = sum / 9;
    }
  }

  const radius = Math.ceil(blur * 3);
  const kernel = Array.from({ length: radius * 2 + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * blur * blur)));
  const total = kernel.reduce((sum, weight) => sum + weight, 0);
  const clamp = (value: number) => Math.min(side - 1, Math.max(0, value));
  for (const [stepX, stepY] of [[1, 0], [0, 1]]) {
    const next = new Float32Array(side * side);
    for (let y = 0; y < side; y += 1) {
      for (let x = 0; x < side; x += 1) {
        let sum = 0;
        for (let i = -radius; i <= radius; i += 1) {
          sum += gray[clamp(y + i * stepY) * side + clamp(x + i * stepX)] * kernel[i + radius];
        }
        next[y * side + x] = sum / total;
      }
    }
    gray = next;
  }

  // Sabit tohumlu parazit: test her çalışmada aynı görüntüyü üretir.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  gray.forEach((value, i) => data.fill(value + (random() + random() - 1) * 24, i * 4, i * 4 + 3));
  return { data, width: side, height: side, colorSpace: "srgb" } as ImageData;
}

/** Tarayıcıdaki setTransform + drawImage işleminin karşılığı. */
function squeeze(image: ImageData, degrees: number) {
  const { width, height, matrix: [a, b, c, d, e, f] } = squeezeTransform(image.width, image.height, degrees);
  const det = a * d - b * c;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [dx, dy] = [x + 0.5 - e, y + 0.5 - f];
      const sx = (d * dx - c * dy) / det - 0.5;
      const sy = (a * dy - b * dx) / det - 0.5;
      const [col, row] = [Math.floor(sx), Math.floor(sy)];
      if (col < 0 || row < 0 || col >= image.width - 1 || row >= image.height - 1) continue;
      const at = (px: number, py: number) => image.data[(py * image.width + px) * 4];
      const top = at(col, row) * (col + 1 - sx) + at(col + 1, row) * (sx - col);
      const bottom = at(col, row + 1) * (col + 1 - sx) + at(col + 1, row + 1) * (sx - col);
      data.fill(top * (row + 1 - sy) + bottom * (sy - row), (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  }
  return { data, width, height, colorSpace: "srgb" } as ImageData;
}

async function read(image: ImageData) {
  const [found] = await readBarcodes(image, { formats: ["QRCode"], tryHarder: true, maxNumberOfSymbols: 1 });
  return found?.text;
}

describe("sınıf koşullarında QR okuma", () => {
  beforeAll(async () => {
    const file = readFileSync(createRequire(import.meta.url).resolve("zxing-wasm/reader/zxing_reader.wasm"));
    await prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(file).buffer }, fireImmediately: true });
  });

  // Genişlikler, 1 metrelik kodun 1920 piksellik kamerada kapladığı yere göredir (1500 / metre).
  it.each<Shot>([
    { name: "arka sıra, 15 m karşıdan", size: 100 },
    { name: "12 m, 45° yandan", size: 125, yaw: 45 },
    { name: "12 m, 45° öbür yandan", size: 125, yaw: -45 },
    { name: "10 m, 45° yandan ve 30° alttan", size: 150, yaw: 45, pitch: 30 },
    { name: "ön sıra, 50° alttan", size: 300, pitch: 50 },
    { name: "6 m, 60° yandan", size: 250, yaw: 60 },
    { name: "4 m, 70° yandan", size: 375, yaw: 70 },
    { name: "5 m, odak kaçık", size: 300, blur: 3 },
  ])("$name", async (shot) => {
    expect(await read(renderShot(shot))).toBe(URL_TEXT);
  });

  it.each<Shot>([
    { name: "60° yandan ve 35° alttan", size: 320, yaw: 60, pitch: -35 },
    { name: "60° öbür yandan ve 35° alttan", size: 320, yaw: -60, pitch: -35 },
    { name: "50° yandan ve 50° alttan", size: 320, yaw: 50, pitch: -50 },
    { name: "60° yandan ve 50° alttan", size: 320, yaw: 60, pitch: -50 },
  ])("köşeden çapraz: $name, sıkıştırılmış karelerden biriyle okunur", async (shot) => {
    const image = renderShot(shot);
    const texts = await Promise.all([read(image), ...SQUEEZE_ANGLES.map((angle) => read(squeeze(image, angle)))]);
    expect(texts).toContain(URL_TEXT);
  });
});
