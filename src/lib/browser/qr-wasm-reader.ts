type Canvas = HTMLCanvasElement | OffscreenCanvas;
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Görüntünün hangi yönde (derece) yarıya sıkıştırılacağı. */
export const SQUEEZE_ANGLES = [45, 0, 135, 90] as const;

/**
 * Kareyi `degrees` yönünde yarıya sıkıştıran dönüşüm. Köşeden veya alttan çapraz bakınca kod
 * eşkenar dörtgene döner ve okuyucu köşe işaretlerini tanıyamaz; uzun yönde sıkıştırınca kod
 * yeniden kareye yaklaşır.
 */
export function squeezeTransform(width: number, height: number, degrees: number) {
  const angle = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const a = 1 - (cos * cos) / 2;
  const b = -(cos * sin) / 2;
  const d = 1 - (sin * sin) / 2;
  const outWidth = Math.ceil(a * width + Math.abs(b) * height);
  const outHeight = Math.ceil(Math.abs(b) * width + d * height);
  return {
    width: outWidth,
    height: outHeight,
    matrix: [
      a, b, b, d,
      (outWidth - a * width - b * height) / 2,
      (outHeight - b * width - d * height) / 2,
    ] as [number, number, number, number, number, number],
  };
}

/**
 * zxing-cpp (WebAssembly) okuyucusunu hazırlar. Hem arka plan işçisi hem de işçi açılamazsa
 * sayfanın kendisi kullanır. Her karede önce görüntünün kendisi, sonra sıradaki sıkıştırılmış
 * hâli denenir; böylece bütün yönler birkaç karede taranır.
 */
export async function createWasmReader(wasmUrl: string, canvas: Canvas) {
  const context = canvas.getContext("2d", { willReadFrequently: true }) as Context | null;
  if (!context) throw new Error("Tuval açılamadı.");

  const { prepareZXingModule, readBarcodes } = await import("zxing-wasm/reader");
  // Varsayılan adres CDN'dir; dosya kendi sunucumuzdan gelmeli.
  await prepareZXingModule({ overrides: { locateFile: () => wasmUrl }, fireImmediately: true });

  const readCanvas = async () => {
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const [found] = await readBarcodes(image, { formats: ["QRCode"], tryHarder: true, maxNumberOfSymbols: 1 });
    return found?.isValid ? found.text : null;
  };

  let turn = 0;
  return async (source: CanvasImageSource, width: number, height: number): Promise<string | null> => {
    // Boyut ataması tuvali temizler ve önceki dönüşümü sıfırlar.
    canvas.width = width;
    canvas.height = height;
    context.drawImage(source, 0, 0, width, height);
    const text = await readCanvas();
    if (text) return text;

    const squeeze = squeezeTransform(width, height, SQUEEZE_ANGLES[turn++ % SQUEEZE_ANGLES.length]);
    canvas.width = squeeze.width;
    canvas.height = squeeze.height;
    context.setTransform(...squeeze.matrix);
    context.drawImage(source, 0, 0, width, height);
    return readCanvas();
  };
}
