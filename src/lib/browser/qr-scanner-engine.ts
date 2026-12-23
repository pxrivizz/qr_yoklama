import jsQR from "jsqr";
import {
  BinaryBitmap,
  DecodeHintType,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  QRCodeReader,
} from "@zxing/library";

import { parseAttendanceScanUrl } from "@/lib/attendance/scan-url";
import type { QrWorkerRequest, QrWorkerResponse } from "@/lib/browser/qr-decoder.worker";
import { createWasmReader } from "@/lib/browser/qr-wasm-reader";

declare global {
  interface Window {
    BarcodeDetector?: {
      new (options?: { formats: string[] }): {
        detect(image: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
      };
      getSupportedFormats?(): Promise<string[]>;
    };
  }
}

// Singleton instances to avoid re-allocating on every frame
let nativeDetector: { detect(image: ImageBitmapSource): Promise<Array<{ rawValue: string }>> } | null = null;
let nativeDetectorChecked = false;
let zxingReader: QRCodeReader | null = null;
let zxingHints: Map<DecodeHintType, unknown> | null = null;

function getNativeDetector() {
  if (nativeDetectorChecked) return nativeDetector;
  nativeDetectorChecked = true;
  if (typeof window !== "undefined" && typeof window.BarcodeDetector === "function") {
    try {
      nativeDetector = new window.BarcodeDetector({ formats: ["qr_code"] });
    } catch {
      nativeDetector = null;
    }
  }
  return nativeDetector;
}

function getZxingReader() {
  if (!zxingReader) {
    zxingReader = new QRCodeReader();
    zxingHints = new Map();
    zxingHints.set(DecodeHintType.TRY_HARDER, true);
  }
  return { reader: zxingReader, hints: zxingHints! };
}

type FrameReader = (video: HTMLVideoElement) => Promise<string | null>;

let wasmReader: FrameReader | null = null;
let wasmReaderLoading: Promise<void> | null = null;

/** Videonun o anki karesini tuvale çizer. */
function drawFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
  const { videoWidth: width, videoHeight: height } = video;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx?.drawImage(video, 0, 0, width, height);
  return ctx;
}

const WORKER_START_TIMEOUT_MS = 15_000;
const WORKER_FRAME_TIMEOUT_MS = 5_000;

/** Çözümlemeyi ayrı iş parçacığında yapar; kamera görüntüsü ve tuşlar takılmaz. */
async function createWorkerReader(wasmUrl: string): Promise<FrameReader> {
  if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") {
    throw new Error("Arka plan çözümleyicisi desteklenmiyor.");
  }
  const worker = new Worker(new URL("./qr-decoder.worker.ts", import.meta.url), { type: "module" });

  const request = (message: QrWorkerRequest, timeoutMs: number, transfer: Transferable[] = []) =>
    new Promise<QrWorkerResponse>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Çözümleyici yanıt vermedi.")), timeoutMs);
      worker.onmessage = ({ data }: MessageEvent<QrWorkerResponse>) => {
        clearTimeout(timer);
        resolve(data);
      };
      worker.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Çözümleyici açılamadı."));
      };
      worker.postMessage(message, transfer);
    });

  try {
    const started = await request({ wasmUrl }, WORKER_START_TIMEOUT_MS);
    if (!("ready" in started) || !started.ready) throw new Error("Çözümleyici açılamadı.");
  } catch (error) {
    worker.terminate();
    throw error;
  }

  return async (video) => {
    const frame = await createImageBitmap(video);
    try {
      const response = await request({ frame }, WORKER_FRAME_TIMEOUT_MS, [frame]);
      if (!("text" in response)) throw new Error("Kare çözümlenemedi.");
      return response.text;
    } catch (error) {
      worker.terminate();
      throw error;
    }
  };
}

async function createMainThreadReader(wasmUrl: string): Promise<FrameReader> {
  const read = await createWasmReader(wasmUrl, document.createElement("canvas"));
  return (video) => read(video, video.videoWidth, video.videoHeight);
}

let workerUnavailable = false;

/**
 * zxing-cpp (WebAssembly) çözümleyicisini yükler. iPhone Safari'de BarcodeDetector yok; jsQR ve
 * zxing-js ise dik açılarda zayıf. Önce arka planda, olmazsa sayfada çalıştırılır; hiçbiri
 * yüklenemezse eski çözümleyicilerle devam edilir, sonraki çağrı yeniden dener.
 */
export function preloadQrDecoder(): Promise<void> {
  wasmReaderLoading ??= (async () => {
    const wasmUrl = new URL(
      new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url).href,
      window.location.href,
    ).href;
    try {
      if (!workerUnavailable) {
        try {
          wasmReader = await createWorkerReader(wasmUrl);
          return;
        } catch {
          workerUnavailable = true;
        }
      }
      wasmReader = await createMainThreadReader(wasmUrl);
    } catch {
      wasmReaderLoading = null;
    }
  })();
  return wasmReaderLoading;
}

/**
 * Sırayla denenen çözümleyiciler:
 * 1. Tarayıcının kendi BarcodeDetector'ı (Android Chrome)
 * 2. zxing-cpp WebAssembly (iPhone dahil; dik açılara ve gürültüye dayanıklı)
 * 3. WebAssembly yüklenene kadar veya yüklenemezse zxing-js ve jsQR
 */
export async function decodeAttendanceQrFromVideo(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
): Promise<string | null> {
  if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    return null;
  }

  const vWidth = video.videoWidth;
  const vHeight = video.videoHeight;
  if (!vWidth || !vHeight) return null;

  // ── Tier 1: Native BarcodeDetector (GPU/Vision framework) ──
  const detector = getNativeDetector();
  if (detector) {
    try {
      const detected = await detector.detect(video);
      if (detected && detected.length > 0 && detected[0].rawValue) {
        const payload = parseAttendanceScanUrl(detected[0].rawValue);
        if (payload) return payload;
      }
    } catch {
      // Fallback to Tier 2 on detector failure
    }
  }

  // ── Tier 2: zxing-cpp WebAssembly ──
  if (wasmReader) {
    try {
      const text = await wasmReader(video);
      return text ? parseAttendanceScanUrl(text) : null;
    } catch {
      // İşçi durduysa sayfada çalışan okuyucuya geç; o yüklenene kadar eski çözümleyiciler çalışır.
      wasmReader = null;
      wasmReaderLoading = null;
      workerUnavailable = true;
      void preloadQrDecoder();
    }
  }

  const ctx = drawFrame(video, canvas);
  if (!ctx) return null;

  // ── Tier 3: ZXing QRCodeReader with HybridBinarizer (handles steep angles & projector glare) ──
  try {
    const { reader, hints } = getZxingReader();
    const source = new HTMLCanvasElementLuminanceSource(canvas);
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));
    const result = reader.decode(bitmap, hints);
    if (result && result.getText()) {
      const payload = parseAttendanceScanUrl(result.getText());
      if (payload) return payload;
    }
  } catch {
    // NotFoundException is expected when no QR is in view
  }

  // ── Tier 4A: jsQR on full frame (attemptBoth) ──
  const fullImageData = ctx.getImageData(0, 0, vWidth, vHeight);
  const jsqrFull = jsQR(fullImageData.data, fullImageData.width, fullImageData.height, {
    inversionAttempts: "attemptBoth",
  });
  if (jsqrFull?.data) {
    const payload = parseAttendanceScanUrl(jsqrFull.data);
    if (payload) return payload;
  }

  // ── Tier 4B: jsQR on Center Region of Interest (ROI) at 1:1 native sensor resolution ──
  // When far away, the center 50% retains micro-details without downsampling blur
  const cropSize = Math.round(Math.min(vWidth, vHeight) * 0.55);
  const startX = Math.round((vWidth - cropSize) / 2);
  const startY = Math.round((vHeight - cropSize) / 2);

  if (cropSize > 50 && startX >= 0 && startY >= 0) {
    const roiImageData = ctx.getImageData(startX, startY, cropSize, cropSize);
    const jsqrRoi = jsQR(roiImageData.data, roiImageData.width, roiImageData.height, {
      inversionAttempts: "attemptBoth",
    });
    if (jsqrRoi?.data) {
      const payload = parseAttendanceScanUrl(jsqrRoi.data);
      if (payload) return payload;
    }
  }

  return null;
}

export const OPTIMAL_CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  video: {
    facingMode: { ideal: "environment" },
    width: { ideal: 2560 },
    height: { ideal: 1440 },
  },
};

const CAMERA_FALLBACK_CONSTRAINTS: MediaStreamConstraints[] = [
  OPTIMAL_CAMERA_CONSTRAINTS,
  { video: { facingMode: "environment" } },
  { video: true },
];

function isExplicitPermissionRejection(error: unknown): boolean {
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
  return (
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    name === "SecurityError"
  );
}

export async function openAttendanceCameraStream(
  mediaDevices: Pick<MediaDevices, "getUserMedia"> = navigator.mediaDevices,
): Promise<MediaStream> {
  let lastError: unknown;
  for (const constraints of CAMERA_FALLBACK_CONSTRAINTS) {
    try {
      return await mediaDevices.getUserMedia(constraints);
    } catch (error) {
      if (isExplicitPermissionRejection(error)) {
        throw error;
      }
      lastError = error;
    }
  }
  throw lastError ?? new Error("Kamera başlatılamadı.");
}

export type ZoomCapability = {
  supported: boolean;
  min: number;
  max: number;
  step: number;
  current: number;
};

export function getCameraZoomCapability(stream: MediaStream | null): ZoomCapability {
  if (!stream) {
    return { supported: false, min: 1, max: 1, step: 0.1, current: 1 };
  }
  const track = stream.getVideoTracks()[0];
  if (!track || typeof track.getCapabilities !== "function") {
    return { supported: false, min: 1, max: 1, step: 0.1, current: 1 };
  }

  try {
    const caps = track.getCapabilities() as MediaTrackCapabilities & {
      zoom?: { min: number; max: number; step: number };
    };
    const settings = track.getSettings() as MediaTrackSettings & { zoom?: number };

    if (caps.zoom && typeof caps.zoom.max === "number" && caps.zoom.max > 1) {
      return {
        supported: true,
        min: caps.zoom.min || 1,
        max: caps.zoom.max,
        step: caps.zoom.step || 0.1,
        current: settings.zoom || 1,
      };
    }
  } catch {
    // Ignore unsupported errors
  }

  return { supported: false, min: 1, max: 1, step: 0.1, current: 1 };
}

type CameraSettings = { focusMode?: "continuous"; zoom?: number; torch?: boolean };

const appliedSettings = new WeakMap<MediaStreamTrack, CameraSettings>();

/**
 * applyConstraints her çağrıda öncekilerin yerine geçer; flaş açılınca yakınlaştırma ve odak
 * sıfırlanmasın diye ayarların hepsi birlikte gönderilir.
 */
async function applyCameraSettings(stream: MediaStream | null, change: CameraSettings): Promise<boolean> {
  const track = stream?.getVideoTracks()[0];
  if (!track || typeof track.applyConstraints !== "function") return false;
  const settings = { ...appliedSettings.get(track), ...change };
  try {
    await track.applyConstraints({
      advanced: Object.entries(settings).map(([key, value]) => ({ [key]: value })) as MediaTrackConstraintSet[],
    });
    appliedSettings.set(track, settings);
    return true;
  } catch {
    return false;
  }
}

/** Destekleyen telefonlarda kamera, kod bulunana kadar kendiliğinden odaklanır. */
export async function enableContinuousFocus(stream: MediaStream | null): Promise<boolean> {
  const track = stream?.getVideoTracks()[0];
  if (!track || typeof track.getCapabilities !== "function") return false;
  const { focusMode } = track.getCapabilities() as MediaTrackCapabilities & { focusMode?: string[] };
  return focusMode?.includes("continuous") ? applyCameraSettings(stream, { focusMode: "continuous" }) : false;
}

export function setCameraZoom(stream: MediaStream | null, zoom: number): Promise<boolean> {
  return applyCameraSettings(stream, { zoom });
}

export type TorchCapability = {
  supported: boolean;
  active: boolean;
};

export function getCameraTorchCapability(stream: MediaStream | null): TorchCapability {
  if (!stream) return { supported: false, active: false };
  const track = stream.getVideoTracks()[0];
  if (!track || typeof track.getCapabilities !== "function") return { supported: false, active: false };

  try {
    const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
    const settings = track.getSettings() as MediaTrackSettings & { torch?: boolean };
    return {
      supported: Boolean(caps.torch),
      active: Boolean(settings.torch),
    };
  } catch {
    return { supported: false, active: false };
  }
}

export function setCameraTorch(stream: MediaStream | null, torch: boolean): Promise<boolean> {
  return applyCameraSettings(stream, { torch });
}
