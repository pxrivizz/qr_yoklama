"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/brand/brand-mark";
import { MaterialIcon } from "@/components/ui/icons";
import { StatusMessage } from "@/components/ui/status-message";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/cn";
import {
  geolocationErrorMessage,
  isBrowserPermissionDenied,
  isGeolocationPermissionDenied,
} from "@/lib/browser/geolocation-error";
import { LocationPermissionHelp } from "@/components/student/location-permission-help";
import {
  decodeAttendanceQrFromVideo,
  getCameraTorchCapability,
  getCameraZoomCapability,
  openAttendanceCameraStream,
  setCameraTorch,
  setCameraZoom,
  type ZoomCapability,
} from "@/lib/browser/qr-scanner-engine";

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

    if (code === 1) {
      throw firstError;
    }

    try {
      return await getSinglePosition({
        enableHighAccuracy: false,
        timeout: 12_000,
        maximumAge: 300_000,
      });
    } catch {
      throw firstError;
    }
  }
}

export function QrScanner({
  initialToken,
  targetCourseId,
}: {
  initialToken?: string;
  targetCourseId?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | undefined>(undefined);
  const handledTokenRef = useRef<string | null>(null);
  const [state, setState] = useState<ScanState>("ready");
  const [courseName, setCourseName] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState(initialToken ? "Yoklamayı doğrula" : "QR kodunu okutun");
  const [message, setMessage] = useState(
    initialToken
      ? "Dersin yoklama koşullarını kontrol etmek için devam edin."
      : "Kamerayı öğretmen ekranındaki QR koduna doğrultun.",
  );
  const [networkWarning, setNetworkWarning] = useState<string>();
  const [permissionDenied, setPermissionDenied] = useState<"location" | "camera">();

  const [zoomCap, setZoomCap] = useState<ZoomCapability>({ supported: false, min: 1, max: 1, step: 0.1, current: 1 });
  const [currentZoom, setCurrentZoom] = useState(1);
  const [hasTorch, setHasTorch] = useState(false);
  const [torchActive, setTorchActive] = useState(false);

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

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current) window.clearTimeout(scanTimerRef.current);
    scanTimerRef.current = undefined;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setTorchActive(false);
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const submitToken = useCallback(
    async (token: string, scannedCourseId?: string) => {
      if (!token || handledTokenRef.current === token) return;
      handledTokenRef.current = token;
      stopCamera();
      setState("checking");
      setTitle("QR doğrulanıyor");
      setMessage("Dersin yoklama koşulları kontrol ediliyor.");

      try {
        setPermissionDenied(undefined);
        const expectedCourseId = targetCourseId ?? scannedCourseId;
        const inspectUrl = new URL("/api/attendance/scan", window.location.origin);
        inspectUrl.searchParams.set("token", token);
        if (expectedCourseId) inspectUrl.searchParams.set("expectedCourseId", expectedCourseId);
        const inspectResponse = await fetch(`${inspectUrl.pathname}${inspectUrl.search}`);
        const inspectBody = (await inspectResponse.json()) as {
          data?: { courseId: string; courseName: string; courseCode: string; requiresLocation: boolean };
          error?: { message?: string };
        };
        if (!inspectResponse.ok) throw new Error(inspectBody.error?.message ?? "QR kodu doğrulanamadı.");
        setCourseName(inspectBody.data ? `${inspectBody.data.courseCode} · ${inspectBody.data.courseName}` : undefined);
        const resolvedCourseId = expectedCourseId ?? inspectBody.data?.courseId;
        if (!resolvedCourseId) throw new Error("QR kodunda ders bilgisi bulunamadı.");

        let position: GeolocationPosition | undefined;
        if (inspectBody.data?.requiresLocation !== false) {
          setTitle("Konum izni gerekli");
          setMessage("Telefonunuz konum erişimi sorarsa İzin Ver seçeneğine dokunun.");
          try {
            position = await currentPosition();
          } catch (error) {
            setPermissionDenied(isGeolocationPermissionDenied(error) ? "location" : undefined);
            throw new Error(geolocationErrorMessage(error));
          }
        }

        const response = await fetch("/api/attendance/scan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            token,
            targetCourseId: resolvedCourseId,
            latitude: position?.coords.latitude,
            longitude: position?.coords.longitude,
            accuracyMeters: position?.coords.accuracy,
          }),
        });
        const body = (await response.json()) as {
          data?: { courseName: string; courseCode: string };
          error?: { message?: string; code?: string };
        };
        if (!response.ok) {
          const errorMessage = body.error?.message ?? "Yoklama kaydedilemedi.";
          if (body.error?.code === "SCHOOL_NETWORK_REQUIRED") {
            setState("error");
            setTitle("Okul ağı gerekli");
            setMessage(errorMessage);
            setNetworkWarning(errorMessage);
            return;
          }
          throw new Error(errorMessage);
        }

        if (body.data) setCourseName(`${body.data.courseCode} · ${body.data.courseName}`);
        setState("success");
        setTitle("Yoklamanız alındı");
        setMessage("Derse katılımınız başarıyla kaydedildi. Bu ekranı kapatabilirsiniz.");
      } catch (caught) {
        setState("error");
        setTitle("Yoklama kaydedilemedi");
        setMessage(caught instanceof Error ? caught.message : "QR kodunu tekrar okutun.");
      }
    },
    [stopCamera, targetCourseId],
  );

  const startCamera = useCallback(async () => {
    handledTokenRef.current = null;
    setPermissionDenied(undefined);

    if (!window.isSecureContext) {
      setState("error");
      setTitle("Güvenli bağlantı gerekli");
      setMessage("Canlı kamera yalnızca HTTPS adresinde çalışır. Bu sayfayı uygulamanın https:// adresinden açın.");
      return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setState("error");
      setTitle("Kamera desteklenmiyor");
      setMessage("Bu tarayıcı canlı kamera erişimini desteklemiyor. Güncel Chrome veya Safari ile tekrar deneyin.");
      return;
    }

    setState("scanning");
    setTitle("Kamera izni gerekli");
    setMessage("Telefonunuz kamera erişimi sorarsa İzin Ver seçeneğine dokunun.");

    try {
      const stream = await openAttendanceCameraStream();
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
      await video.play();
      setTitle("QR kodunu çerçeveye alın");
      setMessage("Kod algılandığında kontrol otomatik başlayacak.");

      const scan = async () => {
        if (!streamRef.current || handledTokenRef.current) return;
        const canvas = canvasRef.current;
        const v = videoRef.current;
        if (canvas && v && v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          const payload = await decodeAttendanceQrFromVideo(v, canvas);
          if (payload) {
            await submitToken(payload.token, payload.courseId);
            return;
          }
        }
        scanTimerRef.current = window.setTimeout(() => void scan(), 75);
      };
      void scan();
    } catch (caught) {
      stopCamera();
      setState("error");
      setTitle("Kamera açılamadı");
      const cameraPermissionDenied = isBrowserPermissionDenied(caught);
      setPermissionDenied(cameraPermissionDenied ? "camera" : undefined);
      setMessage(
        cameraPermissionDenied
          ? "Kamera izni verilmedi. Tarayıcıdaki site ayarlarından kamera iznini açıp tekrar deneyin."
          : caught instanceof Error ? caught.message : "Tarayıcı ayarlarından kamera iznini açıp tekrar deneyin.",
      );
    }
  }, [stopCamera, submitToken]);

  const verifyInitialToken = useCallback(async () => {
    if (!initialToken) return;
    handledTokenRef.current = null;
    await submitToken(initialToken);
  }, [initialToken, submitToken]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  function retryAfterNetworkWarning() {
    setNetworkWarning(undefined);
    handledTokenRef.current = null;
    if (initialToken) {
      void verifyInitialToken();
    } else {
      void startCamera();
    }
  }

  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden bg-background text-on-surface">
      <header className="relative z-10 flex items-center justify-between px-5 pb-3 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <Link href="/" className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface-container-lowest pl-3 pr-4 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container">
          <MaterialIcon name="arrow_back" /> Çık
        </Link>
        <div className="flex items-center gap-3">
          {hasTorch && state === "scanning" && (
            <button
              type="button"
              onClick={() => void handleTorchToggle()}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition",
                torchActive ? "bg-warning-line text-on-warning-container" : "border border-line bg-surface-container-lowest text-on-surface hover:bg-surface-container"
              )}
            >
              <MaterialIcon name={torchActive ? "flashlight_on" : "flashlight_off"} className="text-sm" />
              <span>{torchActive ? "Flaş Açık" : "Flaş"}</span>
            </button>
          )}
          <p className="flex items-center gap-2 font-display text-[15px] font-semibold text-on-surface">
            <BrandMark className="size-5" /> DersDevam
          </p>
        </div>
      </header>

      <div className={cn("relative flex flex-1 items-center justify-center overflow-hidden py-12", state === "scanning" && "mx-5 mb-4 rounded-[24px] border border-line bg-surface-container-high")}>
        {state === "scanning" ? (
          <>
            <video ref={videoRef} playsInline muted className="absolute inset-0 size-full object-cover" aria-label="QR kamera görüntüsü" />
            <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
                        <div className="relative size-64 sm:size-72" aria-hidden="true">
              <span className="absolute left-0 top-0 size-12 rounded-tl-[28px] border-l-4 border-t-4 border-accent" />
              <span className="absolute right-0 top-0 size-12 rounded-tr-[28px] border-r-4 border-t-4 border-accent" />
              <span className="absolute bottom-0 left-0 size-12 rounded-bl-[28px] border-b-4 border-l-4 border-accent" />
              <span className="absolute bottom-0 right-0 size-12 rounded-br-[28px] border-b-4 border-r-4 border-accent" />
              <span className="absolute inset-x-6 top-1/2 h-0.5 bg-accent/80" />
            </div>

            {/* Zoom Controls for distant/back-row scanning */}
            {zoomCap.supported && (
              <div className="absolute bottom-4 inset-x-0 flex flex-col items-center gap-2 z-20">
                <div className="flex items-center gap-1.5 rounded-full border border-line bg-surface-container-lowest p-1" role="group" aria-label="Yakınlaştırma">
                  {[1, 2, 3].filter((lvl) => lvl <= zoomCap.max).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => void handleZoomChange(lvl)}
                      className={cn(
                        "min-h-9 min-w-12 rounded-full text-[13px] transition active:scale-95",
                        Math.abs(currentZoom - lvl) < 0.2
                          ? "bg-ink font-bold text-white"
                          : "font-semibold text-on-surface-variant hover:bg-surface-container"
                      )}
                    >
                      {lvl}x
                    </button>
                  ))}
                </div>
                <span className="rounded-full bg-surface-container-lowest px-3 py-1 text-xs text-on-surface-variant">
                  En arka sıralar için 2x veya 3x yakınlaştırın
                </span>
              </div>
            )}
          </>
        ) : (
          <div
            className={cn(
              "animate-scale-pop grid size-28 place-items-center rounded-full text-center ring-[18px]",
              state === "success" ? "bg-success text-white ring-success-container" : state === "error" ? "bg-error text-white ring-error-container" : "bg-surface-container text-on-surface-variant ring-surface-container-low",
            )}
            aria-hidden="true"
          >
            <span className="font-display text-4xl font-semibold">{state === "success" ? "✓" : state === "error" ? "!" : "QR"}</span>
          </div>
        )}
      </div>

      <section
        className={cn(
          "relative z-10 rounded-t-[24px] border-t border-line px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6 text-center text-on-surface transition-[background-color,color] duration-300",
          state === "success" ? "bg-success-container" : state === "error" ? "bg-error-container" : "bg-surface-container-lowest",
        )}
        aria-live="polite"
      >
        {courseName && <p className="text-xs font-bold text-on-surface-variant">{courseName}</p>}
        <h1 className="mt-1 font-display text-2xl font-semibold leading-tight text-on-surface">{title}</h1>
        <p className="mx-auto mt-2 max-w-sm text-[15px] leading-6 text-on-surface-variant">{message}</p>

        {(state === "ready" || state === "error") && (
          <div className="flex flex-col items-center">
            <Button
              type="button"
              size="lg"
              variant="accent"
              className="mt-6 w-full max-w-sm"
              onClick={() => void (initialToken ? verifyInitialToken() : startCamera())}
            >
              {state === "error"
                ? "Tekrar Dene"
                : initialToken
                  ? "Yoklamayı Doğrula"
                  : "Kamerayı Aç"}
            </Button>
            {state === "error" && (
              permissionDenied ? (
                <div className="mt-4 w-full max-w-sm">
                  <LocationPermissionHelp kind={permissionDenied} onRetry={() => void (initialToken ? verifyInitialToken() : startCamera())} showRetry={false} />
                </div>
              ) : (
              <div className="mt-4 w-full max-w-sm rounded-2xl border border-line bg-surface-container-lowest p-4 text-left text-xs text-on-surface-variant">
                <p className="font-semibold text-on-surface flex items-center gap-1.5">
                  <MaterialIcon name="info" className="text-sm text-primary" />
                  İzin veya Bağlantı Sorunu mu Yaşıyorsunuz?
                </p>
                <ul className="mt-2 space-y-1 list-disc list-inside">
                  <li><strong>Safari (iOS):</strong> Adres çubuğundaki <em>aA</em> veya kilit simgesine dokunun &gt; <em>Web Sitesi Ayarları</em> &gt; Kamera ve Konum&apos;a <strong>İzin Ver</strong> seçin.</li>
                  <li><strong>Chrome (Android):</strong> Kilit simgesine dokunun &gt; <em>İzinler</em> &gt; Kamera ve Konum izinlerini açın.</li>
                  <li>Sayfayı yenileyip tekrar deneyin.</li>
                </ul>
              </div>
              )
            )}
          </div>
        )}
        {state === "checking" && (
          <div className="mx-auto mt-6 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-surface-container">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-accent" />
          </div>
        )}
        {state === "success" && <p className="mt-6 text-sm font-semibold text-success">İşlem tamamlandı</p>}
      </section>

      <Modal
        open={Boolean(networkWarning)}
        onClose={() => setNetworkWarning(undefined)}
        title="Eduroam bağlantısı gerekli"
        description="Cihazınız okul ağı üzerinden görünmüyor."
        className="max-w-md"
      >
        <div className="grid gap-5">
          <StatusMessage variant="warning" icon="wifi_off" title="Eduroam’a bağlı değilsiniz">
            {networkWarning} Telefonunuzun Wi-Fi ayarlarından <strong>eduroam</strong> ağına
            bağlandıktan sonra tekrar deneyin.
          </StatusMessage>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setNetworkWarning(undefined)}>
              Kapat
            </Button>
            <Button type="button" onClick={retryAfterNetworkWarning}>
              Ağa Bağlandım, Tekrar Dene
            </Button>
          </div>
        </div>
      </Modal>
    </main>
  );
}
