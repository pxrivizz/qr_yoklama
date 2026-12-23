"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { useCountdown } from "@/components/ui/countdown-bar";
import { Button } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";
import { LiveIndicator } from "@/components/ui/live-indicator";
import { StatusMessage } from "@/components/ui/status-message";
import { activeSessionForCourse } from "@/lib/attendance/active-session-state";
import { formatPreparatorySlot } from "@/lib/attendance/slot";

type SessionState = {
  courseId: string;
  sessionId: string;
  courseName: string;
  courseCode: string;
  slotType: "WEEKLY" | "CALENDAR_PERIOD";
  weekNumber: number | null;
  sessionIndexInWeek: number | null;
  sessionDate: string | null;
  lessonPeriod: number | null;
  presentCount: number;
  enrollmentCount: number;
  attendees: Array<{
    id: string;
    name: string;
    schoolNumber: string;
    recordedAt: string;
    status: "PRESENT" | "LATE" | "FLAGGED";
  }>;
  qrDataUrl: string;
  /** Kodun yenilenmesine kalan süre; bilgisayarın saati yanlış olsa da doğru sayılır. */
  refreshInMs: number;
  refreshSeconds: number;
  refreshAt: number;
};

const attendanceTimeFormatter = new Intl.DateTimeFormat("tr-TR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Istanbul",
});

function studentInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toLocaleUpperCase("tr-TR"))
    .join("");
}

function AttendeeList({
  attendees,
  className,
}: {
  attendees: SessionState["attendees"];
  className?: string;
}) {
  if (attendees.length === 0) {
    return (
      <div className="px-6 py-8 text-center">
        <span className="mx-auto grid size-10 place-items-center rounded-full bg-surface-container text-on-surface-variant" aria-hidden="true">
          <MaterialIcon name="person_add" />
        </span>
        <p className="mt-3 text-sm font-semibold text-on-surface">Henüz katılım yok</p>
        <p className="mt-1 text-xs leading-5 text-on-surface-variant">QR kodunu okutan öğrenciler burada görünecek.</p>
      </div>
    );
  }

  return (
    <ul className={className} aria-label="Katılan öğrenciler">
      {attendees.map((attendee, index) => (
        <li key={attendee.id} className="flex items-center gap-3 border-t border-line-soft px-5 py-3 first:border-t-0">
          <span className="grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold bg-surface-container text-on-surface" aria-hidden="true">
            {studentInitials(attendee.name)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-[15px] font-semibold text-on-surface">{attendee.name}</p>
              {index === 0 && <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold bg-success-container text-success">Son gelen</span>}
              {attendee.status === "LATE" && <span className="shrink-0 rounded-full bg-warning-container px-2 py-0.5 text-[11px] font-bold text-on-warning-container">Geç</span>}
            </div>
            <p className="mt-0.5 truncate text-[13px] text-on-surface-variant">{attendee.schoolNumber}</p>
          </div>
          <time className="shrink-0 text-[13px] tabular-nums text-on-surface-variant" dateTime={attendee.recordedAt}>
            {attendanceTimeFormatter.format(new Date(attendee.recordedAt))}
          </time>
        </li>
      ))}
    </ul>
  );
}

type QrDisplayProps = {
  courseId: string;
};

export function QrDisplay({ courseId }: QrDisplayProps) {
  const router = useRouter();
  const [sessionState, setState] = useState<SessionState>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [closing, setClosing] = useState(false);
  const [isProjectionMode, setIsProjectionMode] = useState(false);
  const [showProjectionAttendees, setShowProjectionAttendees] = useState(true);
  const state = activeSessionForCourse(courseId, sessionState);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        setIsProjectionMode((prev) => !prev);
      } else if (e.key === "Escape" && isProjectionMode) {
        setIsProjectionMode(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isProjectionMode]);

  const fetchState = useCallback(async () => {
    const response = await fetch(`/api/courses/${courseId}/sessions/active`);
    const body = (await response.json()) as {
      data?: Omit<SessionState, "refreshAt"> | null;
      error?: { message?: string };
    };

    if (!response.ok) {
      throw new Error(body.error?.message ?? "Yoklama oturumu yüklenemedi.");
    }

    return body.data ? { ...body.data, refreshAt: Date.now() + body.data.refreshInMs } : null;
  }, [courseId]);

  const load = useCallback(async () => {
    try {
      const data = await fetchState();
      setError(undefined);
      setState(data ?? undefined);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Yoklama oturumu yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [fetchState]);

  useEffect(() => {
    let cancelled = false;

    void fetchState()
      .then((data) => {
        if (cancelled) return;
        setError(undefined);
        setState(data ?? undefined);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(caught instanceof Error ? caught.message : "Yoklama oturumu yüklenemedi.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fetchState]);

  const sessionId = state?.sessionId;

  useEffect(() => {
    if (!sessionId) return;
    const id = window.setInterval(() => {
      void fetchState().then((data) => setState(data ?? undefined)).catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(id);
  }, [fetchState, sessionId]);

  const { remainingSeconds, totalSeconds } = useCountdown({
    totalSeconds: state?.refreshSeconds ?? 40,
    expiresAt: state?.refreshAt ?? 0,
    onExpire: state ? () => void load() : undefined,
  });
  const slotLabel = state?.slotType === "CALENDAR_PERIOD" && state.sessionDate && state.lessonPeriod
    ? formatPreparatorySlot(state.sessionDate, state.lessonPeriod)
    : `Hafta ${state?.weekNumber}, Oturum ${state?.sessionIndexInWeek}`;

  async function closeSession() {
    if (!window.confirm("Yoklamayı bitirmek istediğinize emin misiniz?")) return;

    setClosing(true);
    try {
      const response = await fetch(`/api/courses/${courseId}/sessions/active`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const body = (await response.json()) as { error?: { message?: string } };
        throw new Error(body.error?.message ?? "Yoklama bitirilemedi.");
      }
      router.push("/ogretmen");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Yoklama bitirilemedi.");
    } finally {
      setClosing(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <p className="font-body-md text-body-md text-on-surface-variant">Yükleniyor…</p>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-6 bg-background px-4 text-center">
        {error && <StatusMessage variant="error">{error}</StatusMessage>}
        <div>
          <h2 className="font-h2 text-h2 text-on-surface">Yoklama oturumu yok</h2>
          <p className="mt-2 font-body-md text-body-md text-on-surface-variant">
            {error
              ? "Yoklama oturumu yüklenirken bir sorun oluştu veya oturum sonlandırılmış olabilir."
              : "Oturumu başlattığınızda QR kodu burada görünecek ve öğrenciler okutabilecek."}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button variant="secondary" onClick={() => void load()} disabled={loading}>
            {loading ? "Yenileniyor…" : "Tekrar Dene"}
          </Button>
          <Button variant="critical" onClick={() => void closeSession()} disabled={closing}>
            {closing ? "Bitiriliyor…" : "Oturumu Sıfırla / Sonlandır"}
          </Button>
          <Link
            href="/ogretmen"
            className="inline-flex min-h-11 items-center justify-center rounded-[10px] bg-surface-container px-5 py-2.5 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-high"
          >
            Derslerime Dön
          </Link>
        </div>
      </div>
    );
  }

  const presentPercent = state.enrollmentCount ? Math.min(100, (state.presentCount / state.enrollmentCount) * 100) : 0;
  const countdownPercent = totalSeconds > 0 ? (remainingSeconds / totalSeconds) * 100 : 0;

  return (
    <div className="min-h-dvh bg-background text-on-surface">
      <div className="animate-fade-in-up mx-auto flex max-w-[1440px] flex-col gap-6 px-4 pt-6 pb-24 sm:px-6 lg:px-9 lg:pt-7">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <Link
              href="/ogretmen"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-line bg-surface-container-lowest px-3.5 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <MaterialIcon name="arrow_back" className="text-lg" /> Derslerim
            </Link>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-on-surface-variant">{state.courseCode} · {slotLabel}</p>
              <h1 className="mt-0.5 truncate font-display text-[clamp(1.375rem,2.4vw,1.625rem)] font-semibold text-on-surface">{state.courseName}</h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-success-container px-3.5 text-sm font-semibold text-success">
              {state.presentCount} / {state.enrollmentCount} öğrenci geldi
            </span>
            <button
              type="button"
              onClick={() => setIsProjectionMode(true)}
              title="Sınıf projeksiyonunda dev boyutta göster (F)"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface-container-lowest px-4 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <MaterialIcon name="fullscreen" className="text-lg" />
              <span>Projeksiyon Modu (F)</span>
            </button>
            <button
              type="button"
              onClick={() => void closeSession()}
              disabled={closing}
              className="inline-flex min-h-11 items-center rounded-xl bg-ink px-[18px] text-sm font-bold text-white transition-colors hover:bg-ink-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-60"
            >
              {closing ? "Bitiriliyor…" : "Oturumu Sonlandır"}
            </button>
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <section className="flex flex-col items-center justify-center gap-5 rounded-[20px] border border-line bg-surface-container-lowest p-6 text-center text-on-surface sm:p-8">
            <div>
              <h2 className="font-display text-[22px] font-semibold">Yoklama QR Kodu</h2>
              <p className="mt-1.5 text-[15px] text-on-surface-variant">Öğrencilerin yoklamaya katılması için kodu taratın.</p>
            </div>

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={state.qrDataUrl}
              alt="Yoklama QR kodu"
              width={520}
              height={520}
              className="size-[min(72vw,460px)] object-contain"
              style={{ imageRendering: "pixelated" }}
            />

            <div className="w-full max-w-[470px]">
              <div className="flex justify-between text-sm font-semibold text-on-surface-variant">
                <span>QR otomatik yenileniyor</span>
                <span className="tabular-nums">{remainingSeconds} saniye</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-container" aria-hidden="true">
                <div className="h-full rounded-full bg-accent transition-[width] duration-1000 ease-linear" style={{ width: `${countdownPercent}%` }} />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsProjectionMode(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white transition-colors hover:bg-ink-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              title="Sınıf projeksiyonunda dev boyutta göster (Kısayol: F)"
            >
              <MaterialIcon name="fullscreen" className="text-lg" />
              <span>Dev Projeksiyon / Amfi Modu (F)</span>
            </button>

            {error && <StatusMessage variant="error" className="w-full max-w-md">{error}</StatusMessage>}
          </section>

          <aside className="flex min-h-0 flex-col gap-5 rounded-[20px] border border-line bg-surface-container-lowest p-6 sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-on-surface-variant">Canlı durum</h2>
                <div className="mt-1 flex items-baseline gap-2.5">
                  <p className="font-display text-[clamp(3rem,6vw,4.5rem)] leading-none font-semibold tabular-nums text-on-surface">{state.presentCount}</p>
                  <p className="text-xl text-on-surface-variant">{state.enrollmentCount} öğrenciden</p>
                </div>
              </div>
              <span className="text-[15px] font-semibold text-on-surface-variant">
                %{state.enrollmentCount ? Math.round((state.presentCount / state.enrollmentCount) * 100) : 0}
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-container" role="progressbar" aria-label="Katılım oranı" aria-valuemin={0} aria-valuemax={state.enrollmentCount} aria-valuenow={state.presentCount}>
              <div className="h-full rounded-full bg-accent" style={{ width: `${presentPercent}%` }} />
            </div>

            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center justify-between border-b border-line-soft pb-2 text-[13px] font-semibold text-on-surface-variant">
                <span>Gelen öğrenciler</span>
                <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-success-container px-2.5 py-1 text-xs font-semibold text-success">Canlı</span>
              </div>
              <AttendeeList
                attendees={state.attendees}
                className="-mx-5 max-h-[440px] overflow-y-auto"
              />
              <p className="mt-auto border-t border-line-soft pt-3 text-center text-[13px] text-on-surface-variant">Yeni katılımlar 5 saniyede bir güncellenir</p>
            </div>
          </aside>
        </div>
      </div>

      {/* ── Amfi / Dev Projeksiyon Modu Overlay ── */}
      {isProjectionMode && (
        <div className="fixed inset-0 z-50 flex flex-col bg-background text-on-surface select-none">
          {/* Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-container-lowest px-6 py-3.5">
            <div className="flex items-center gap-3">
              <span className="rounded-full bg-surface-container px-2.5 py-1 text-xs font-semibold text-on-surface-variant">
                {state.courseCode}
              </span>
              <h2 className="font-display text-base font-semibold text-on-surface sm:text-lg">{state.courseName}</h2>
              <span className="text-xs text-on-surface-variant font-medium hidden sm:inline">
                {slotLabel}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex min-h-11 items-center gap-2 rounded-xl bg-success-container px-3.5 text-sm font-semibold text-success">
                <MaterialIcon name="people" className="text-base" />
                <span>{state.presentCount} / {state.enrollmentCount} Katıldı</span>
              </div>
              <button
                type="button"
                onClick={() => setShowProjectionAttendees((prev) => !prev)}
                aria-pressed={showProjectionAttendees}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface-container-lowest px-4 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <MaterialIcon name={showProjectionAttendees ? "visibility_off" : "format_list_bulleted"} className="text-base" />
                <span>{showProjectionAttendees ? "Listeyi Gizle" : "Gelenleri Göster"}</span>
              </button>
              <button
                type="button"
                onClick={() => setIsProjectionMode(false)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface-container-lowest px-4 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                title="Projeksiyon modundan çık (ESC veya F)"
              >
                <MaterialIcon name="fullscreen_exit" className="text-base" />
                <span>Kapat (ESC)</span>
              </button>
            </div>
          </div>

          {/* Huge QR Center Stage + Live Attendees */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4 sm:p-8">
              <div className="relative flex max-h-full max-w-full flex-col items-center rounded-[20px] border border-line bg-surface-container-lowest p-4 sm:p-8 lg:p-10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={state.qrDataUrl}
                  alt="Yoklama Dev QR Kodu"
                  className={
                    showProjectionAttendees
                      ? "size-[min(28vh,72vw)] md:size-[min(66vh,46vw)] lg:size-[min(68vh,56vw)] max-w-[760px] max-h-[760px] object-contain"
                      : "size-[min(68vh,78vw)] md:size-[min(72vh,72vw)] max-w-[850px] max-h-[850px] object-contain"
                  }
                  style={{ imageRendering: "pixelated" }}
                />
                <div className="mt-3 flex w-full items-center justify-end px-2 text-xs font-semibold text-on-surface-variant sm:mt-4">
                  <span className="tabular-nums text-on-surface">Yenilenme: {remainingSeconds}s</span>
                </div>
              </div>
            </div>

            {showProjectionAttendees && (
              <aside className="flex max-h-[34vh] w-full shrink-0 flex-col border-t border-line bg-surface-container-lowest md:max-h-none md:w-72 md:border-t-0 md:border-l lg:w-96">
                <div className="flex items-center justify-between border-b border-line px-5 py-4">
                  <div>
                    <h3 className="text-sm font-bold text-on-surface">Gelen öğrenciler</h3>
                    <p className="mt-0.5 text-xs text-on-surface-variant">5 saniyede bir güncellenir</p>
                  </div>
                  <LiveIndicator />
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <AttendeeList
                    attendees={state.attendees}
                  />
                </div>
              </aside>
            )}
          </div>

          {/* Bottom Info Bar */}
          <div className="flex items-center justify-between border-t border-line bg-surface-container-lowest px-6 py-2.5 text-xs text-on-surface-variant">
            <span className="flex items-center gap-2">
              <MaterialIcon name="info" className="text-sm text-on-surface-variant" />
              Öğrenciler normal kamera veya uygulama üzerinden okutabilir.
            </span>
            <span className="text-on-surface-variant">
              Çıkmak için <strong>ESC</strong> veya <strong>F</strong> tuşuna basın
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
