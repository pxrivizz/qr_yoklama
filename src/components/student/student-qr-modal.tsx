"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import {
  geolocationErrorMessage,
  isBrowserPermissionDenied,
  isGeolocationPermissionDenied,
} from "@/lib/browser/geolocation-error";
import { LocationPermissionHelp } from "@/components/student/location-permission-help";
import {
  decodeQrFromVideo,
  getCameraTorchCapability,
  getCameraZoomCapability,
  openAttendanceCameraStream,
  setCameraTorch,
  setCameraZoom,
  type ZoomCapability,
} from "@/lib/browser/qr-scanner-engine";

type StudentQrModalProps = {
  open: boolean;
  onClose: () => void;
  targetCourseId?: string;
  targetCourseName?: string;
  onSuccess?: (courseName: string) => void;
};

type ScanState = "ready" | "scanning" | "checking" | "success" | "error";

function getSinglePosition(options: PositionOptions) {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

async function currentPosition(): Promise<GeolocationPosition> {
  try {
    return await getSinglePosition({
      enableHighAccuracy: true,
      timeout: 8_000,
      maximumAge: 60_000,
    });
  } catch (firstError) {
    const code =
      typeof firstError === "object" && firstError !== null && "code" in firstError
        ? Number((firstError as { code: unknown }).code)
        : undefined;

    if (code === 1) throw firstError;

    return await getSinglePosition({
      enableHighAccuracy: false,
      timeout: 12_000,
      maximumAge: 300_000,
    });
  }
}

export function StudentQrModal({
  open,
  onClose,
  targetCourseId,
  targetCourseName,
  onSuccess,
}: StudentQrModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | undefined>(undefined);
  const handledTokenRef = useRef<string | null>(null);
  const isCancelledRef = useRef(false);
  const onSuccessRef = useRef(onSuccess);

  const [state, setState] = useState<ScanState>("ready");
  const [statusTitle, setStatusTitle] = useState("Kamera Başlatılıyor");
  const [statusMessage, setStatusMessage] = useState(
    targetCourseName
      ? `${targetCourseName} dersi için öğretmen ekranındaki QR kodu kameraya gösterin.`
      : "Öğretmen ekranındaki QR kodunu kameraya gösterin.",
  );

  const [zoomCap, setZoomCap] = useState<ZoomCapability>({ supported: false, min: 1, max: 1, step: 0.1, current: 1 });
  const [currentZoom, setCurrentZoom] = useState(1);
  const [hasTorch, setHasTorch] = useState(false);
  const [torchActive, setTorchActive] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState<"location" | "camera">();

  const handleZoomChange = useCallback(async (level: number) => {
    if (!streamRef.current) return;
    const ok = await setCameraZoom(streamRef.current, level);
    if (ok) setCurrentZoom(level);
  }, []);

  const handleTorchToggle = useCallback(async () => {
    if (!streamRef.current) return;
    const next = !torchActive;
    const ok = await setCameraTorch(streamRef.current, next);
    if (ok) setTorchActive(next);
  }, [torchActive]);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  const stopCamera = useCallback(() => {
    isCancelledRef.current = true;
    if (scanTimerRef.current) window.clearTimeout(scanTimerRef.current);
    scanTimerRef.current = undefined;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setTorchActive(false);
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const submitToken = useCallback(
    async (token: string) => {
      if (!token || handledTokenRef.current === token) return;
      handledTokenRef.current = token;
      stopCamera();
      setState("checking");
      setStatusTitle("QR Doğrulanıyor");
      setStatusMessage("Konum, ders eşleşmesi ve ağ güvenliği kontrol ediliyor...");

      try {
        setPermissionDenied(undefined);
        // Inspect token with targetCourseId check
        const inspectUrl = targetCourseId
          ? `/api/attendance/scan?token=${encodeURIComponent(token)}&expectedCourseId=${encodeURIComponent(targetCourseId)}`
          : `/api/attendance/scan?token=${encodeURIComponent(token)}`;

        const inspectRes = await fetch(inspectUrl);
        const inspectJson = await inspectRes.json();
        if (!inspectRes.ok) {
          throw new Error(inspectJson.error?.message ?? "QR kodu doğrulanamadı.");
        }

        // Get location
        let pos: GeolocationPosition | undefined;
        if (inspectJson.data?.requiresLocation !== false) {
          try {
            pos = await currentPosition();
          } catch (geoErr) {
            setPermissionDenied(isGeolocationPermissionDenied(geoErr) ? "location" : undefined);
            throw new Error(geolocationErrorMessage(geoErr));
          }
        }

        // Submit attendance scan
        const response = await fetch("/api/attendance/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            targetCourseId,
            latitude: pos?.coords.latitude,
            longitude: pos?.coords.longitude,
            accuracyMeters: pos?.coords.accuracy,
            scanSource: "Öğrenci Kamerası",
          }),
        });

        const json = await response.json();
        if (!response.ok) {
          throw new Error(json.error?.message ?? "Yoklama kaydedilemedi.");
        }

        const courseLabel = json.data?.courseName ?? targetCourseName ?? "Ders";
        setState("success");
        setStatusTitle(`${courseLabel} yoklamasına katılımınız başarıyla kaydedildi`);
        setStatusMessage("");

        onSuccessRef.current?.(courseLabel);
      } catch (err) {
        setState("error");
        setStatusTitle("Yoklama Alınamadı");
        setStatusMessage(err instanceof Error ? err.message : "QR kodu okunamadı.");
      }
    },
    [stopCamera, targetCourseId, targetCourseName],
  );

  const startCamera = useCallback(async () => {
    isCancelledRef.current = false;
    handledTokenRef.current = null;
    setPermissionDenied(undefined);
    setState("scanning");
    setStatusTitle("QR Kodunu Okutun");
    setStatusMessage(
      targetCourseName
        ? `${targetCourseName} dersi QR kodunu yeşil çerçevenin ortasına hizalayın.`
        : "QR kodunu karenin ortasına hizalayın.",
    );

    if (!navigator.mediaDevices?.getUserMedia) {
      setState("error");
      setStatusTitle("Kamera Desteklenmiyor");
      setStatusMessage("Tarayıcınız kamera erişimini desteklemiyor veya güvenli bağlantı (HTTPS) gerekebilir.");
      return;
    }

    try {
      const stream = await openAttendanceCameraStream();

      if (isCancelledRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;

      const zCap = getCameraZoomCapability(stream);
      setZoomCap(zCap);
      setCurrentZoom(zCap.current);

      const tCap = getCameraTorchCapability(stream);
      setHasTorch(tCap.supported);
      setTorchActive(tCap.active);

      const video = videoRef.current;
      if (!video) return;

      video.srcObject = stream;
      await video.play().catch(() => { });

      const scanFrame = async () => {
        if (isCancelledRef.current || handledTokenRef.current) return;
        const v = videoRef.current;
        const c = canvasRef.current;
        if (!v || !c || v.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
          scanTimerRef.current = window.setTimeout(() => void scanFrame(), 100);
          return;
        }

        const token = await decodeQrFromVideo(v, c);
        if (token) {
          void submitToken(token);
          return;
        }

        scanTimerRef.current = window.setTimeout(() => void scanFrame(), 75);
      };

      void scanFrame();
    } catch (caught) {
      setState("error");
      setStatusTitle("Kamera Açılamadı");
      const cameraPermissionDenied = isBrowserPermissionDenied(caught);
      setPermissionDenied(cameraPermissionDenied ? "camera" : undefined);
      setStatusMessage(
        cameraPermissionDenied
          ? "Kamera izni verilmedi. Tarayıcıdaki site ayarlarından kamera iznini açıp tekrar deneyin."
          : "Kamera izni verilmedi veya cihazınızda kamera bulunamadı.",
      );
    }
  }, [submitToken, targetCourseName]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (open) {
        void startCamera();
      } else {
        stopCamera();
        setState("ready");
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      stopCamera();
    };
  }, [open, startCamera, stopCamera]);

  function handleClose() {
    stopCamera();
    onClose();
  }

  function handleRetry() {
    handledTokenRef.current = null;
    void startCamera();
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      variant="immersive"
      tone="light"
      title={
        state === "success"
          ? statusTitle
          : state === "error"
            ? "Yoklama Hatası"
            : targetCourseName
              ? `QR Yoklama · ${targetCourseName}`
              : "Ders QR Kodu Oku"
      }
      description={state === "success" || state === "error" || state === "checking" ? undefined : statusMessage}
    >
      <div className="flex flex-1 flex-col">

        {state === "scanning" && (
          <div className="flex flex-col items-center gap-4">
            <div className="relative aspect-square w-full max-w-[300px] overflow-hidden rounded-[28px] border border-line bg-surface-container-high">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />

              {/* Vizör köşeleri */}
              <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                <span className="absolute left-0 top-0 size-12 rounded-tl-[28px] border-l-4 border-t-4 border-accent" />
                <span className="absolute right-0 top-0 size-12 rounded-tr-[28px] border-r-4 border-t-4 border-accent" />
                <span className="absolute bottom-0 left-0 size-12 rounded-bl-[28px] border-b-4 border-l-4 border-accent" />
                <span className="absolute bottom-0 right-0 size-12 rounded-br-[28px] border-b-4 border-r-4 border-accent" />
                <span className="absolute inset-x-6 top-1/2 h-0.5 bg-accent/80" />
              </div>

              {hasTorch && (
                <button
                  type="button"
                  onClick={() => void handleTorchToggle()}
                  className={cn(
                    "absolute right-3 top-3 z-10 inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold backdrop-blur transition",
                    torchActive ? "bg-warning-line text-on-warning-container" : "bg-black/55 text-white hover:bg-black/75",
                  )}
                >
                  <MaterialIcon name={torchActive ? "flashlight_on" : "flashlight_off"} className="text-sm" />
                  <span>{torchActive ? "Flaş Açık" : "Flaş"}</span>
                </button>
              )}
            </div>

            {zoomCap.supported && (
              <div className="flex gap-1.5 rounded-full border border-line bg-surface-container-lowest p-1" role="group" aria-label="Yakınlaştırma">
                {[1, 2, 3].filter((lvl) => lvl <= zoomCap.max).map((lvl) => {
                  const active = Math.abs(currentZoom - lvl) < 0.2;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      aria-pressed={active}
                      onClick={() => void handleZoomChange(lvl)}
                      className={cn(
                        "min-h-9 min-w-12 rounded-full text-[13px] transition active:scale-95",
                        active ? "bg-ink font-bold text-white" : "font-semibold text-on-surface-variant hover:bg-surface-container",
                      )}
                    >
                      {lvl}x
                    </button>
                  );
                })}
              </div>
            )}
            <span className="text-center text-xs text-on-surface-variant">
              {zoomCap.supported ? "En arka için 2x/3x yakınlaştırın" : "Kodu karenin içine getirin"}
            </span>
          </div>
        )}

        {state === "checking" && (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 py-10 text-center">
            <div className="grid size-28 place-items-center rounded-full bg-surface-container">
              <div className="size-16 rounded-full border-4 border-line border-t-accent animate-spin" aria-hidden="true" />
            </div>
            <h3 className="font-display text-2xl font-semibold leading-tight text-on-surface">{statusTitle}</h3>
            <p className="max-w-xs text-[15px] leading-6 text-on-surface-variant">{statusMessage}</p>
          </div>
        )}

        {state === "success" && (
          <div className="flex flex-1 flex-col items-center pt-10 text-center">
            <div className="grid size-28 place-items-center rounded-full bg-success-container">
              <div className="grid size-[76px] place-items-center rounded-full bg-success text-white">
                <MaterialIcon name="check" className="text-[44px]" />
              </div>
            </div>
            <p aria-hidden="true" className="mt-7 font-display text-[26px] leading-[1.2] font-semibold text-on-surface [overflow-wrap:anywhere]">
              {statusTitle}
            </p>
            <Button
              type="button"
              variant="accent"
              size="lg"
              onClick={handleClose}
              className="mt-auto w-full"
            >
              Tamamla ve Kapat
            </Button>
          </div>
        )}

        {state === "error" && (
          <div className="flex flex-1 flex-col items-center pt-8 text-center">
            <div className="grid size-28 place-items-center rounded-full bg-error-container">
              <div className="grid size-[76px] place-items-center rounded-full bg-error text-white">
                <MaterialIcon name="priority_high" className="text-[40px]" />
              </div>
            </div>
            <h3 className="mt-7 font-display text-2xl font-semibold leading-tight text-on-surface">{statusTitle}</h3>
            <p className="mt-2 max-w-sm text-[15px] leading-6 text-on-surface-variant">
              {statusMessage}
            </p>
            <div className="mt-6 w-full text-left">
              {permissionDenied ? (
                <LocationPermissionHelp kind={permissionDenied} onRetry={handleRetry} showRetry={false} />
              ) : (
                <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-container-lowest p-4">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-container text-xs font-bold italic text-on-surface-variant">
                    i
                  </span>
                  <p className="text-sm leading-5 text-on-surface-variant">
                    <strong className="text-on-surface">Eğer konum hatası alırsanız (cihaz ile ilgili), tarayıcıyı değiştirin.</strong>
                  </p>
                </div>
              )}
            </div>
            <div className="mt-auto flex w-full items-center gap-3 pt-6">
              <Button type="button" variant="secondary" size="lg" onClick={handleClose} className="flex-1">
                Kapat
              </Button>
              <Button type="button" variant="primary" size="lg" onClick={handleRetry} className="flex-1">
                Tekrar Dene
              </Button>
            </div>
          </div>
        )}

        {state === "scanning" && (
          <button
            type="button"
            onClick={handleClose}
            className="mt-auto min-h-12 w-full rounded-[14px] border border-line bg-surface-container-lowest text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container"
          >
            Vazgeç
          </button>
        )}
      </div>

    </Modal>
  );
}
