"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { LocationPermissionHelp } from "@/components/student/location-permission-help";
import { Button } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import {
  geolocationErrorMessage,
  isBrowserPermissionDenied,
  isGeolocationPermissionDenied,
} from "@/lib/browser/geolocation-error";
import {
  decodeAttendanceQrFromVideo,
  enableContinuousFocus,
  getCameraTorchCapability,
  getCameraZoomCapability,
  openAttendanceCameraStream,
  preloadQrDecoder,
  setCameraTorch,
  setCameraZoom,
  type ZoomCapability,
} from "@/lib/browser/qr-scanner-engine";

type Phase = "idle" | "scanning" | "checking" | "success" | "error";
type CheckKey = "camera" | "location" | "network" | "device";
type CheckState = "pending" | "active" | "done" | "failed" | "skipped";
type CheckMode = "REQUIRED" | "DISABLED";

type ScanChecks = {
  location: CheckMode;
  network: CheckMode;
  device: CheckMode;
  allowedRadiusMeters: number;
};

type ScanResult = {
  courseName: string;
  courseCode: string;
  recordedAt: string;
  attendanceStatus: string;
  checks: ScanChecks;
  /** YDO'da absentCount yıllık toplam, shuffleCount bu shuffle'daki saattir. */
  absence: { absentCount: number; shuffleCount?: number | null; limit: number | null; unit: "hours" | "sessions" };
};

type ApiError = { message?: string; code?: string };

const INITIAL_CHECKS: Record<CheckKey, CheckState> = {
  camera: "pending",
  location: "pending",
  network: "pending",
  device: "pending",
};

/** Kod bu süre okunmazsa kamera 1x ile 2x arasında kendiliğinden geçiş yapar. */
const AUTO_ZOOM_INTERVAL_MS = 4_000;

/** Sunucu hata kodu → güvenlik kontrolleri listesinde kırmızıya dönecek satır. */
const FAILED_CHECK_BY_CODE: Partial<Record<string, CheckKey>> = {
  SCHOOL_LOCATION_REQUIRED: "location",
  LOCATION_ACCURACY_REQUIRED: "location",
  SCHOOL_NETWORK_REQUIRED: "network",
  DEVICE_ALREADY_USED: "device",
};

class ScanError extends Error {
  constructor(message: string, readonly code?: string, readonly title = "Yoklama alınamadı") {
    super(message);
  }
}

function getSinglePosition(options: PositionOptions) {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

async function currentPosition(): Promise<GeolocationPosition> {
  try {
    return await getSinglePosition({ enableHighAccuracy: true, timeout: 8_000, maximumAge: 60_000 });
  } catch (firstError) {
    const code =
      typeof firstError === "object" && firstError !== null && "code" in firstError
        ? Number((firstError as { code: unknown }).code)
        : undefined;
    if (code === 1) throw firstError;
    try {
      return await getSinglePosition({ enableHighAccuracy: false, timeout: 12_000, maximumAge: 300_000 });
    } catch {
      throw firstError;
    }
  }
}

/** "21 Aralık, 10:08" (İstanbul saati). */
function formatRecordedAt(value: string) {
  const date = new Date(value);
  const day = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "Europe/Istanbul" }).format(date);
  const time = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }).format(date);
  return `${day}, ${time}`;
}

export type AttendanceScanFlowProps = {
  targetCourseId?: string;
  targetCourseName?: string;
  targetCourseCode?: string;
  /** Telefon kamerasıyla açılan bağlantıdaki QR kodu; varsa kamera açılmaz. */
  initialToken?: string;
  /** Modal açıldığında kamera kendiliğinden başlar; sayfada öğrenci düğmeye basar. */
  autoStart?: boolean;
  closeLabel: string;
  onClose: () => void;
  onDone: () => void;
  onSuccess?: (courseLabel: string) => void;
};

export function AttendanceScanFlow({
  targetCourseId,
  targetCourseName,
  targetCourseCode,
  initialToken,
  autoStart = false,
  closeLabel,
  onClose,
  onDone,
  onSuccess,
}: AttendanceScanFlowProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | undefined>(undefined);
  const handledTokenRef = useRef<string | null>(null);
  /** Süresi dolmuş kodlar; tahtadaki yenilenene kadar yeniden gönderilmez. */
  const expiredTokensRef = useRef(new Set<string>());
  const cancelledRef = useRef(false);
  const onSuccessRef = useRef(onSuccess);

  const [phase, setPhase] = useState<Phase>("idle");
  const [checks, setChecks] = useState(INITIAL_CHECKS);
  const [policy, setPolicy] = useState<ScanChecks>();
  const [courseCode, setCourseCode] = useState(targetCourseCode);
  const [result, setResult] = useState<ScanResult>();
  const [errorTitle, setErrorTitle] = useState("Yoklama alınamadı");
  const [errorMessage, setErrorMessage] = useState("");
  const [permissionDenied, setPermissionDenied] = useState<"location" | "camera">();
  const [helpOpen, setHelpOpen] = useState(false);

  const [zoomCap, setZoomCap] = useState<ZoomCapability>({ supported: false, min: 1, max: 1, step: 0.1, current: 1 });
  const [currentZoom, setCurrentZoom] = useState(1);
  const [autoZoom, setAutoZoom] = useState(true);
  const [waitingNewCode, setWaitingNewCode] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [torchActive, setTorchActive] = useState(false);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  const setCheck = useCallback((key: CheckKey, state: CheckState) => {
    setChecks((current) => ({ ...current, [key]: state }));
  }, []);

  const stopCamera = useCallback(() => {
    cancelledRef.current = true;
    if (scanTimerRef.current) window.clearTimeout(scanTimerRef.current);
    scanTimerRef.current = undefined;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setTorchActive(false);
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const fail = useCallback((caught: unknown) => {
    const code = caught instanceof ScanError ? caught.code : undefined;
    const failedCheck = code ? FAILED_CHECK_BY_CODE[code] : undefined;
    setChecks((current) => {
      const next = { ...current };
      for (const key of Object.keys(next) as CheckKey[]) {
        if (next[key] === "active") next[key] = "pending";
      }
      if (failedCheck) next[failedCheck] = "failed";
      return next;
    });
    setErrorTitle(caught instanceof ScanError ? caught.title : "Yoklama alınamadı");
    setErrorMessage(caught instanceof Error ? caught.message : "QR kodunu tekrar okutun.");
    setPhase("error");
  }, []);

  const submitToken = useCallback(
    /** Kameradan okunan kodun süresi dolmuşsa false döner; kamera açık kalır, tarama sürer. */
    async (token: string, fromCamera = false): Promise<boolean> => {
      if (!token || handledTokenRef.current === token) return true;
      handledTokenRef.current = token;
      setPermissionDenied(undefined);
      setPhase("checking");
      setCheck("camera", "done");

      try {
        const inspectUrl = new URL("/api/attendance/scan", window.location.origin);
        inspectUrl.searchParams.set("token", token);
        if (targetCourseId) inspectUrl.searchParams.set("expectedCourseId", targetCourseId);
        const inspectResponse = await fetch(`${inspectUrl.pathname}${inspectUrl.search}`);
        const inspectBody = (await inspectResponse.json()) as {
          data?: { courseId: string; courseName: string; courseCode: string; checks: ScanChecks };
          error?: ApiError;
        };
        if (fromCamera && inspectBody.error?.code === "QR_EXPIRED" && !cancelledRef.current) {
          expiredTokensRef.current.add(token);
          handledTokenRef.current = null;
          setWaitingNewCode(true);
          setPhase("scanning");
          return false;
        }
        stopCamera();
        if (!inspectResponse.ok || !inspectBody.data) {
          throw new ScanError(inspectBody.error?.message ?? "QR kodu doğrulanamadı.", inspectBody.error?.code);
        }
        const inspected = inspectBody.data;
        setCourseCode(inspected.courseCode);
        setPolicy(inspected.checks);
        setChecks({
          camera: "done",
          location: inspected.checks.location === "REQUIRED" ? "active" : "skipped",
          network: inspected.checks.network === "REQUIRED" ? "pending" : "skipped",
          device: inspected.checks.device === "REQUIRED" ? "pending" : "skipped",
        });

        let position: GeolocationPosition | undefined;
        if (inspected.checks.location === "REQUIRED") {
          try {
            position = await currentPosition();
          } catch (error) {
            setPermissionDenied(isGeolocationPermissionDenied(error) ? "location" : undefined);
            throw new ScanError(geolocationErrorMessage(error), "SCHOOL_LOCATION_REQUIRED", "Konum alınamadı");
          }
        }

        // Ağ, cihaz ve konum sunucuda tek istekte doğrulanır.
        setChecks((current) => ({
          ...current,
          network: current.network === "skipped" ? "skipped" : "active",
          device: current.device === "skipped" ? "skipped" : "active",
        }));
        const response = await fetch("/api/attendance/scan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            token,
            targetCourseId: targetCourseId ?? inspected.courseId,
            latitude: position?.coords.latitude,
            longitude: position?.coords.longitude,
            accuracyMeters: position?.coords.accuracy,
            scanSource: "Öğrenci Kamerası",
          }),
        });
        const body = (await response.json()) as { data?: ScanResult; error?: ApiError };
        if (!response.ok || !body.data) {
          const code = body.error?.code;
          throw new ScanError(
            body.error?.message ?? "Yoklama kaydedilemedi.",
            code,
            code === "SCHOOL_NETWORK_REQUIRED" ? "Okul ağı gerekli" : "Yoklama alınamadı",
          );
        }

        setChecks((current) => {
          const next = { ...current };
          for (const key of Object.keys(next) as CheckKey[]) {
            if (next[key] !== "skipped") next[key] = "done";
          }
          return next;
        });
        setResult(body.data);
        setPhase("success");
        onSuccessRef.current?.(body.data.courseName);
      } catch (caught) {
        stopCamera();
        fail(caught);
      }
      return true;
    },
    [fail, setCheck, stopCamera, targetCourseId],
  );

  const startCamera = useCallback(async () => {
    cancelledRef.current = false;
    handledTokenRef.current = null;
    setPermissionDenied(undefined);
    setHelpOpen(false);
    setAutoZoom(true);
    setWaitingNewCode(false);
    setChecks(INITIAL_CHECKS);
    setCheck("camera", "active");

    if (!window.isSecureContext) {
      fail(new ScanError("Canlı kamera yalnızca HTTPS adresinde çalışır. Bu sayfayı uygulamanın https:// adresinden açın.", "CAMERA", "Güvenli bağlantı gerekli"));
      setCheck("camera", "failed");
      return;
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      fail(new ScanError("Bu tarayıcı canlı kamera erişimini desteklemiyor. Güncel Chrome veya Safari ile tekrar deneyin.", "CAMERA", "Kamera desteklenmiyor"));
      setCheck("camera", "failed");
      return;
    }

    setPhase("scanning");
    void preloadQrDecoder();
    try {
      const stream = await openAttendanceCameraStream();
      if (cancelledRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      void enableContinuousFocus(stream);

      const zoom = getCameraZoomCapability(stream);
      setZoomCap(zoom);
      setCurrentZoom(zoom.current);
      const torch = getCameraTorchCapability(stream);
      setHasTorch(torch.supported);
      setTorchActive(torch.active);

      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      setCheck("camera", "done");

      const scan = async () => {
        if (cancelledRef.current || handledTokenRef.current) return;
        const v = videoRef.current;
        const c = canvasRef.current;
        if (v && c && v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          const token = await decodeAttendanceQrFromVideo(v, c);
          if (cancelledRef.current) return;
          if (token && !expiredTokensRef.current.has(token) && (await submitToken(token, true))) return;
        }
        scanTimerRef.current = window.setTimeout(() => void scan(), 75);
      };
      void scan();
    } catch (caught) {
      stopCamera();
      const denied = isBrowserPermissionDenied(caught);
      setPermissionDenied(denied ? "camera" : undefined);
      fail(new ScanError(
        denied
          ? "Kamera izni verilmedi. Tarayıcıdaki site ayarlarından kamera iznini açıp tekrar deneyin."
          : "Kamera izni verilmedi veya cihazınızda kamera bulunamadı.",
        "CAMERA",
        "Kamera açılamadı",
      ));
      setCheck("camera", "failed");
    }
  }, [fail, setCheck, stopCamera, submitToken]);

  const verifyInitialToken = useCallback(() => {
    if (!initialToken) return;
    handledTokenRef.current = null;
    setChecks(INITIAL_CHECKS);
    void submitToken(initialToken);
  }, [initialToken, submitToken]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (autoStart && !initialToken) void startCamera();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      stopCamera();
    };
  }, [autoStart, initialToken, startCamera, stopCamera]);

  function retry() {
    if (initialToken) verifyInitialToken();
    else void startCamera();
  }

  function close() {
    stopCamera();
    onClose();
  }

  // Arka sıradaki öğrenci tuşlara dokunmadan da okutabilsin; elle seçilen düzeye karışılmaz.
  const canAutoZoom = phase === "scanning" && autoZoom && zoomCap.supported && zoomCap.max >= 2;
  useEffect(() => {
    if (!canAutoZoom) return;
    const timer = window.setTimeout(async () => {
      const level = currentZoom < 1.8 ? 2 : 1;
      if (await setCameraZoom(streamRef.current, level)) setCurrentZoom(level);
    }, AUTO_ZOOM_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [canAutoZoom, currentZoom]);

  async function changeZoom(level: number) {
    setAutoZoom(false);
    if (streamRef.current && (await setCameraZoom(streamRef.current, level))) setCurrentZoom(level);
  }

  async function toggleTorch() {
    const next = !torchActive;
    if (streamRef.current && (await setCameraTorch(streamRef.current, next))) setTorchActive(next);
  }

  if (phase === "success" && result) {
    return <ScanSuccess result={result} onDone={onDone} />;
  }

  if (phase === "error") {
    return (
      <ScanFailure
        title={errorTitle}
        message={errorMessage}
        checks={checks}
        policy={policy}
        linkMode={Boolean(initialToken)}
        permissionDenied={permissionDenied}
        onRetry={retry}
        onClose={close}
      />
    );
  }

  const scanning = phase === "scanning";
  return (
    <div className="relative flex min-h-full flex-1 flex-col overflow-hidden bg-ink text-white">
      <video
        ref={videoRef}
        playsInline
        muted
        aria-label="QR kamera görüntüsü"
        className={cn("absolute inset-0 size-full object-cover", !scanning && "invisible")}
      />
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      <header className="relative z-10 flex items-center gap-3 px-5 pb-2 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <button
          type="button"
          aria-label={closeLabel}
          onClick={close}
          className="grid size-12 shrink-0 place-items-center rounded-full bg-ink-raised text-white transition-colors hover:bg-ink-line"
        >
          <MaterialIcon name="close" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          {(courseCode ?? targetCourseName) && (
            <p className="truncate text-[13px] font-semibold text-ink-muted">{courseCode ?? targetCourseName}</p>
          )}
          <p className="text-[17px] font-bold leading-6">Yoklamaya katıl</p>
        </div>
        {hasTorch && scanning ? (
          <button
            type="button"
            aria-label={torchActive ? "Flaşı kapat" : "Flaşı aç"}
            aria-pressed={torchActive}
            onClick={() => void toggleTorch()}
            className={cn(
              "grid size-12 shrink-0 place-items-center rounded-full transition-colors",
              torchActive ? "bg-white text-ink" : "bg-ink-raised text-white hover:bg-ink-line",
            )}
          >
            <MaterialIcon name={torchActive ? "flash_on" : "flash_off"} />
          </button>
        ) : (
          <span className="size-12 shrink-0" aria-hidden="true" />
        )}
      </header>

      <div className="flex flex-1 flex-col items-center gap-4 px-6 pb-5 pt-3">
        {/* Çerçeve kalan yüksekliğe göre küçülür ama her zaman kare kalır. */}
        <div className="grid min-h-40 w-full flex-1 place-items-center [container-type:size]" aria-hidden="true">
          <div className="relative size-[min(76cqw,100cqh,300px)] rounded-[28px] shadow-[0_0_0_9999px_rgba(12,23,40,0.62)]">
            {!scanning && <div className="absolute inset-0 rounded-[28px] bg-ink-raised" />}
            <span className="absolute -left-0.5 -top-0.5 size-16 rounded-tl-[30px] border-l-4 border-t-4 border-accent" />
            <span className="absolute -right-0.5 -top-0.5 size-16 rounded-tr-[30px] border-r-4 border-t-4 border-accent" />
            <span className="absolute -bottom-0.5 -left-0.5 size-16 rounded-bl-[30px] border-b-4 border-l-4 border-accent" />
            <span className="absolute -bottom-0.5 -right-0.5 size-16 rounded-br-[30px] border-b-4 border-r-4 border-accent" />
            {scanning && (
              <span className="qr-scan-line absolute inset-0 grid place-items-center">
                <span className="h-0.5 w-3/4 rounded-full bg-accent" />
              </span>
            )}
            {phase === "checking" && (
              <div className="absolute inset-0 grid place-items-center">
                <span className="size-14 animate-spin rounded-full border-4 border-ink-line border-t-accent" />
              </div>
            )}
            {phase === "idle" && (
              <div className="absolute inset-0 grid place-items-center text-ink-muted">
                <MaterialIcon name={initialToken ? "link" : "qr_code_scanner"} className="text-[56px]" />
              </div>
            )}
          </div>
        </div>

        <p className="relative z-10 text-center text-[17px] font-medium" aria-live="polite">
          {phase === "checking"
            ? "QR kodu okundu, doğrulanıyor"
            : initialToken
              ? "Yoklama bağlantısı açıldı"
              : waitingNewCode
                ? "Kodun süresi dolmuş, tahtadaki yeni kodu bekleyin"
                : "Tahtadaki QR kodu çerçeveye getirin"}
        </p>

        {scanning && zoomCap.supported && (
          <div className="relative z-10 flex flex-col items-center gap-2">
            <div className="flex gap-1 rounded-full bg-ink-raised p-1" role="group" aria-label="Yakınlaştırma">
              {[1, 2, 3].filter((level) => level <= zoomCap.max).map((level) => {
                const active = Math.abs(currentZoom - level) < 0.2;
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={active}
                    onClick={() => void changeZoom(level)}
                    className={cn(
                      "min-h-11 min-w-[60px] rounded-full text-[15px] font-bold transition active:scale-95",
                      active ? "bg-white text-ink" : "text-white hover:bg-ink-line",
                    )}
                  >
                    {level}x
                  </button>
                );
              })}
            </div>
            <p className="text-sm text-ink-soft [@media(max-height:620px)]:hidden">Arka sıradaysanız 2x veya 3x deneyin</p>
          </div>
        )}
      </div>

      <section
        className={cn(
          "relative z-10 rounded-t-[28px] bg-surface-container-lowest px-6 text-on-surface",
          scanning ? "pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-5" : "pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6",
        )}
      >
        <h2 className={scanning ? "sr-only" : "text-[17px] font-bold"}>Güvenlik kontrolleri</h2>
        {scanning ? (
          <>
            <CompactCheckList checks={checks} />
            <button
              type="button"
              aria-expanded={helpOpen}
              onClick={() => setHelpOpen((open) => !open)}
              className="mt-2 min-h-11 w-full rounded-[14px] text-[15px] font-semibold text-accent transition-colors hover:bg-surface-container"
            >
              Kod okunamıyor mu? Yardım al
            </button>
            {helpOpen && <ScanHelp />}
          </>
        ) : (
          <CheckList checks={checks} policy={policy} linkMode={Boolean(initialToken)} className="mt-3" />
        )}

        {phase === "idle" && (
          <Button type="button" variant="accent" size="lg" className="mt-5 w-full" onClick={retry}>
            {initialToken ? "Yoklamayı Doğrula" : "Kamerayı Aç"}
          </Button>
        )}
      </section>
    </div>
  );
}

const COMPACT_CHECKS: { key: CheckKey; label: string }[] = [
  { key: "camera", label: "Kamera" },
  { key: "location", label: "Konum" },
  { key: "network", label: "Kampüs ağı" },
  { key: "device", label: "Cihaz" },
];

/** Tarama sırasında kameraya yer bırakan tek satırlık kontrol özeti. */
function CompactCheckList({ checks }: { checks: Record<CheckKey, CheckState> }) {
  return (
    <ul className="grid grid-cols-4 gap-2">
      {COMPACT_CHECKS.map(({ key, label }) => (
        <li key={key} className="flex flex-col items-center gap-1.5 text-center">
          <CheckIcon state={checks[key]} />
          <span className={cn("text-[13px] font-medium", checks[key] === "done" ? "text-on-surface" : "text-on-surface-variant")}>
            {label}
          </span>
        </li>
      ))}
    </ul>
  );
}

function CheckList({
  checks,
  policy,
  linkMode,
  className,
}: {
  checks: Record<CheckKey, CheckState>;
  policy?: ScanChecks;
  linkMode: boolean;
  className?: string;
}) {
  const rows: { key: CheckKey; label: string; hint?: string }[] = [
    {
      key: "camera",
      label: linkMode
        ? "Yoklama bağlantısı"
        : { pending: "Kamera", active: "Kamera açılıyor", done: "Kamera hazır", failed: "Kamera açılamadı", skipped: "Kamera" }[checks.camera],
    },
    {
      key: "location",
      label: { pending: "Konum", active: "Konum doğrulanıyor", done: "Konum doğrulandı", failed: "Konum doğrulanamadı", skipped: "Konum kontrolü kapalı" }[checks.location],
      hint: checks.location === "skipped" ? undefined : policy ? `Derslik çevresi · ${policy.allowedRadiusMeters} m` : "Derslik çevresi",
    },
    {
      key: "network",
      label: { pending: "Kampüs ağı", active: "Kampüs ağı doğrulanıyor", done: "Kampüs ağı doğrulandı", failed: "Kampüs ağı dışındasınız", skipped: "Ağ kontrolü kapalı" }[checks.network],
      hint: checks.network === "skipped" ? undefined : "eduroam",
    },
    {
      key: "device",
      label: { pending: "Cihaz eşleşmesi", active: "Cihaz eşleşmesi kontrol ediliyor", done: "Cihaz eşleşti", failed: "Bu cihaz başka bir hesapla kullanıldı", skipped: "Cihaz kontrolü kapalı" }[checks.device],
    },
  ];

  return (
    <ul className={cn("grid gap-2.5", className)} aria-live="polite">
      {rows.map((row) => {
        const state = row.key === "camera" && linkMode && checks.camera === "pending" ? "done" : checks[row.key];
        return (
          <li key={row.key} className="flex min-h-9 items-center gap-3">
            <CheckIcon state={state} />
            <span
              className={cn(
                "min-w-0 flex-1 text-[16px]",
                state === "active" && "font-bold text-on-surface",
                state === "done" && "text-on-surface",
                state === "failed" && "font-semibold text-error",
                (state === "pending" || state === "skipped") && "text-on-surface-variant",
              )}
            >
              {row.label}
            </span>
            {row.hint && <span className="shrink-0 text-sm text-on-surface-variant">{row.hint}</span>}
          </li>
        );
      })}
    </ul>
  );
}

function CheckIcon({ state }: { state: CheckState }) {
  if (state === "done") {
    return (
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-success-container text-success">
        <MaterialIcon name="check" className="text-[18px]" />
        <span className="sr-only">Tamam</span>
      </span>
    );
  }
  if (state === "failed") {
    return (
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-error-container text-error">
        <MaterialIcon name="close" className="text-[18px]" />
        <span className="sr-only">Başarısız</span>
      </span>
    );
  }
  if (state === "active") {
    return (
      <span className="size-8 shrink-0 animate-spin rounded-full border-[3px] border-line border-t-accent">
        <span className="sr-only">Kontrol ediliyor</span>
      </span>
    );
  }
  if (state === "skipped") {
    return (
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-container text-on-surface-variant">
        <MaterialIcon name="remove" className="text-[18px]" />
        <span className="sr-only">Gerekmiyor</span>
      </span>
    );
  }
  return (
    <span className="size-8 shrink-0 rounded-full border-2 border-line">
      <span className="sr-only">Bekliyor</span>
    </span>
  );
}

function ScanHelp() {
  return (
    <ul className="mt-4 grid list-disc gap-1.5 pl-5 text-sm leading-5 text-on-surface-variant">
      <li>Telefonu tahtaya dik tutun ve kodun tamamını çerçeveye alın.</li>
      <li>Arka sıradaysanız 2x veya 3x yakınlaştırın.</li>
      <li>Projeksiyon parlıyorsa telefonu hafifçe eğin; karanlıksa flaşı açın.</li>
      <li>
        <strong className="text-on-surface">Kamera açılmıyorsa:</strong> Safari&apos;de adres çubuğundaki <em>aA</em> simgesinden,
        Chrome&apos;da kilit simgesinden kamera ve konum iznini açın, sonra sayfayı yenileyin.
      </li>
    </ul>
  );
}

function ScanSuccess({ result, onDone }: { result: ScanResult; onDone: () => void }) {
  const late = result.attendanceStatus === "LATE";
  const { absentCount, shuffleCount, limit, unit } = result.absence;
  const isYdo = unit === "hours";
  const overLimit = limit !== null && absentCount >= limit;
  const rows: { label: string; value: string; ok: boolean }[] = [
    { label: "Konum", value: result.checks.location === "REQUIRED" ? "Derslikte" : "Kontrol edilmedi", ok: result.checks.location === "REQUIRED" },
    { label: "Ağ", value: result.checks.network === "REQUIRED" ? "Kampüs ağı" : "Kontrol edilmedi", ok: result.checks.network === "REQUIRED" },
    { label: "Cihaz", value: result.checks.device === "REQUIRED" ? "Eşleşti" : "Kontrol edilmedi", ok: result.checks.device === "REQUIRED" },
  ];

  return (
    <div className="flex min-h-full flex-1 flex-col bg-background px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(3rem,env(safe-area-inset-top))] text-on-surface">
      <div className="mx-auto grid size-32 place-items-center rounded-full bg-success-container animate-scale-pop">
        <div className="grid size-[86px] place-items-center rounded-full bg-success text-white">
          <MaterialIcon name="check" className="text-[48px]" />
        </div>
      </div>
      <h2 className="mt-8 text-center font-display text-[32px] font-semibold leading-tight" role="status">
        Katılımınız alındı
      </h2>
      <p className="mt-2 text-center text-[17px] leading-7 text-on-surface-variant">
        {result.courseCode} · {result.courseName}
        <br />
        {formatRecordedAt(result.recordedAt)}
      </p>
      {late && (
        <p className="mx-auto mt-3 rounded-full bg-warning-container px-3 py-1 text-sm font-semibold text-on-warning-container">
          Geç katılım olarak kaydedildi
        </p>
      )}

      <dl className="mt-8 divide-y divide-line-soft rounded-[20px] border border-line bg-surface-container-lowest px-5">
        {rows.map((row) => (
          <div key={row.label} className="flex min-h-14 items-center justify-between gap-4">
            <dt className="text-[16px] text-on-surface-variant">{row.label}</dt>
            <dd className={cn("text-[16px] font-semibold", row.ok ? "text-success" : "text-on-surface-variant")}>{row.value}</dd>
          </div>
        ))}
        {isYdo && shuffleCount != null && (
          <div className="flex min-h-14 items-center justify-between gap-4">
            <dt className="text-[16px] text-on-surface-variant">Bu shuffle&apos;daki devamsızlık</dt>
            <dd className="text-[16px] font-bold tabular-nums text-on-surface">{shuffleCount} saat</dd>
          </div>
        )}
        <div className="flex min-h-14 items-center justify-between gap-4">
          <dt className="text-[16px] text-on-surface-variant">{isYdo ? "Yıllık toplam devamsızlık" : "Bu dersteki devamsızlık"}</dt>
          <dd className={cn("text-[16px] font-bold tabular-nums", overLimit ? "text-error" : "text-on-surface")}>
            {limit === null ? absentCount : `${absentCount} / ${limit}`}
            {isYdo ? " saat" : ""}
          </dd>
        </div>
      </dl>
      <p className="mt-4 text-center text-sm text-on-surface-variant">Hocanızın listesine eklendi</p>

      <Button type="button" variant="accent" size="lg" className="mt-auto min-h-14 w-full text-[17px]" onClick={onDone}>
        Ana sayfaya dön
      </Button>
    </div>
  );
}

function ScanFailure({
  title,
  message,
  checks,
  policy,
  linkMode,
  permissionDenied,
  onRetry,
  onClose,
}: {
  title: string;
  message: string;
  checks: Record<CheckKey, CheckState>;
  policy?: ScanChecks;
  linkMode: boolean;
  permissionDenied?: "location" | "camera";
  onRetry: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(3rem,env(safe-area-inset-top))] text-on-surface">
      <div className="mx-auto grid size-28 place-items-center rounded-full bg-error-container animate-scale-pop">
        <div className="grid size-[76px] place-items-center rounded-full bg-error text-white">
          <MaterialIcon name="priority_high" className="text-[40px]" />
        </div>
      </div>
      <h2 className="mt-7 text-center font-display text-[28px] font-semibold leading-tight" role="alert">
        {title}
      </h2>
      <p className="mx-auto mt-2 max-w-sm text-center text-[16px] leading-6 text-on-surface-variant">{message}</p>
      {checks.network === "failed" && (
        <p className="mx-auto mt-2 max-w-sm text-center text-sm leading-5 text-on-surface-variant">
          Telefonunuzun Wi-Fi ayarlarından <strong className="text-on-surface">eduroam</strong> ağına bağlanıp tekrar deneyin.
        </p>
      )}

      <div className="mt-7 rounded-[20px] border border-line bg-surface-container-lowest p-5">
        <h3 className="text-[15px] font-bold">Güvenlik kontrolleri</h3>
        <CheckList checks={checks} policy={policy} linkMode={linkMode} className="mt-3" />
      </div>

      {permissionDenied && (
        <div className="mt-4">
          <LocationPermissionHelp kind={permissionDenied} onRetry={onRetry} showRetry={false} />
        </div>
      )}

      <div className="mt-auto flex gap-3 pt-6">
        <Button type="button" variant="secondary" size="lg" className="flex-1" onClick={onClose}>
          Kapat
        </Button>
        <Button type="button" variant="accent" size="lg" className="flex-1" onClick={onRetry}>
          Tekrar Dene
        </Button>
      </div>
    </div>
  );
}
