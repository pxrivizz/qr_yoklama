"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableHead, TableRow, Th, Td } from "@/components/ui/table";
import { StudentQrModal } from "./student-qr-modal";
import { cn } from "@/lib/cn";
import type { StudentCourseAttendanceDetail } from "@/lib/students/attendance-service";
import { AbsenceLimitMeter } from "./absence-limit-meter";
import { formatPreparatorySlot } from "@/lib/attendance/slot";

type CourseDetailViewProps = {
  initialData: StudentCourseAttendanceDetail;
};

function formatDateTime(dateVal: string | Date) {
  const d = typeof dateVal === "string" ? new Date(dateVal) : dateVal;
  if (isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function attendanceSlotLabel(slot: {
  slotType: "WEEKLY" | "CALENDAR_PERIOD";
  weekNumber: number | null;
  sessionIndexInWeek: number | null;
  sessionDate: string | Date | null;
  lessonPeriod: number | null;
}) {
  if (slot.slotType === "CALENDAR_PERIOD" && slot.sessionDate && slot.lessonPeriod) {
    return formatPreparatorySlot(slot.sessionDate, slot.lessonPeriod);
  }
  return `Hafta ${slot.weekNumber}, ${slot.sessionIndexInWeek}. oturum`;
}

export function CourseDetailView({ initialData }: CourseDetailViewProps) {
  const [data, setData] = useState<StudentCourseAttendanceDetail>(initialData);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [isRefreshing, startTransition] = useTransition();

  const course = data.course;
  const summary = data.summary;
  const activeSession = data.activeSession;

  const refetchData = useCallback(async (signal?: AbortSignal) => {
    startTransition(async () => {
      try {
        const res = await fetch(`/api/student/courses/${course.id}`, { signal });
        if (res.ok) {
          const json = await res.json();
          if (json.data) {
            setData(json.data);
          }
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          console.error("Ders verisi yenilenemedi:", err);
        }
      }
    });
  }, [course.id]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setInterval(() => {
      void refetchData(controller.signal);
    }, 12000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [refetchData]);

  function handleQrScanSuccess() {
    void refetchData();
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <section className="rounded-[20px] border border-line bg-surface-container-lowest px-5 py-5 sm:px-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <Link
              href="/ogrenci"
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-on-surface-variant transition-colors hover:text-on-surface"
            >
              <MaterialIcon name="arrow_back" className="text-lg" /> Öğrenci paneline dön
            </Link>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-on-surface-variant">
              <span className="font-bold text-on-surface-variant">{course.code}</span>
              {data.enrollment.isMandatory && (
                <><span aria-hidden="true">·</span><span>Zorunlu ders</span></>
              )}
            </div>
            <h1 className="mt-1 font-display text-[26px] leading-[1.2] font-semibold tracking-[-0.01em] text-on-surface sm:text-3xl">
              {course.name}
            </h1>
            <p className="mt-2 text-sm leading-5 text-on-surface-variant">
              Öğretim Üyesi: <span className="font-medium text-on-surface">{course.teacher.name ?? course.teacher.email}</span>
              {" · "}Öğrenci No: <span className="tabular-nums text-on-surface">{data.enrollment.schoolNumberOnList}</span>
            </p>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void refetchData()}
            disabled={isRefreshing}
            className="min-h-11 shrink-0 gap-1.5 shadow-none"
          >
            <MaterialIcon
              name="sync"
              className={cn("text-base", isRefreshing && "animate-spin")}
            />
            Yenile
          </Button>
        </div>
      </section>

      {summary.hasLimit && (
        <AbsenceLimitMeter
          absenceCount={summary.totalAbsenceCount}
          limit={summary.limit!}
          level={summary.limitLevel === "none" ? "safe" : summary.limitLevel}
          isFailed={summary.isFailed}
        />
      )}

      <section aria-labelledby="attendance-summary-heading">
        <h2 id="attendance-summary-heading" className="mb-2.5 text-[17px] font-bold text-on-surface">
          Devamsızlık özeti
        </h2>
        <dl className="grid grid-cols-2 overflow-hidden rounded-[20px] border border-line bg-surface-container-lowest sm:grid-cols-4">
          <div className="border-b border-line-soft px-4 py-5 sm:border-b-0 sm:px-5">
            <dt className="text-xs font-medium text-on-surface-variant">
              {summary.ydo ? "Yıllık toplam devamsızlık" : "Toplam devamsızlık"}
            </dt>
            <dd className={cn(
              "mt-2 font-display text-[28px] leading-none font-semibold tabular-nums",
              summary.isFailed ? "text-error" : "text-on-surface",
            )}>
              {summary.totalAbsenceCount}
            </dd>
            <dd className="mt-0.5 text-xs text-on-surface-variant">
              {summary.hasLimit
                ? `${summary.ydo ? "Yıllık hak" : "Sınır"}: ${summary.limit} ${summary.ydo ? "ders saati" : "oturum"}`
                : "Sınır belirtilmedi"}
            </dd>
            {summary.ydo && (
              <dd className="text-xs text-on-surface-variant">
                Bu shuffle&apos;da {summary.ydo.local} saat · önceki shuffle&apos;lardan {summary.ydo.carried} saat
              </dd>
            )}
            {summary.excusedAbsenceCount > 0 && (
              <dd className="text-xs text-on-surface-variant">
                {summary.excusedAbsenceCount} mazeretli devamsızlık sınıra sayılmaz
              </dd>
            )}
          </div>

          <div className="border-b border-l border-line-soft px-4 py-5 sm:border-b-0 sm:px-5">
            <dt className="text-xs font-medium text-on-surface-variant">Katıldığı oturum</dt>
            <dd className="mt-2 font-display text-[28px] leading-none font-semibold text-success tabular-nums">
              {summary.attendedCount} <span className="text-sm font-normal text-on-surface-variant">/ {summary.totalSessions}</span>
            </dd>
            <dd className="mt-0.5 text-xs text-on-surface-variant">Tamamlanan oturumlar</dd>
          </div>

          <div className="px-4 py-5 sm:border-l sm:border-line-soft sm:px-5">
            <dt className="text-xs font-medium text-on-surface-variant">Kalan hak</dt>
            <dd className={cn(
              "mt-2 font-display text-[28px] leading-none font-semibold tabular-nums",
              summary.remainingAllowance !== null && summary.remainingAllowance <= 0
                ? "text-error"
                : summary.remainingAllowance === 1
                ? "text-error"
                : "text-on-surface",
            )}>
              {summary.hasLimit && summary.remainingAllowance !== null
                ? `${summary.remainingAllowance} ${summary.ydo ? "ders saati" : "oturum"}`
                : "Belirtilmedi"}
            </dd>
            <dd className="mt-0.5 text-xs text-on-surface-variant">
              {summary.hasLimit
                ? (summary.isFailed ? "Hak bitti — kaldınız" : summary.ydo ? "Yıllık kalan hak" : "Kalan hak")
                : "Öğretmen sınır belirlemedi"}
            </dd>
          </div>

          <div className="border-l border-line-soft px-4 py-5 sm:px-5">
            <dt className="text-xs font-medium text-on-surface-variant">Katılım oranı</dt>
            <dd className="mt-2 font-display text-[28px] leading-none font-semibold text-on-surface tabular-nums">
              %{summary.attendanceRate}
            </dd>
            <dd className="mt-0.5 text-xs text-on-surface-variant">
              Devamsızlık Oranı: %{summary.absencePercentage}
            </dd>
          </div>
        </dl>
      </section>

      <section
        aria-labelledby="qr-attendance-heading"
        className={cn(
          "overflow-hidden rounded-[20px]",
          activeSession && !activeSession.alreadyAttended
            ? "border border-success-line bg-surface-container-lowest"
            : "border border-line bg-surface-container-lowest",
        )}
      >
        <div className={cn(
          "px-5 pt-5 sm:px-6",
          !(activeSession && !activeSession.alreadyAttended) && "border-b border-line-soft pb-4",
        )}>
          <h2 id="qr-attendance-heading" className={cn(
            "text-[17px] font-bold",
            "text-on-surface",
          )}>
            QR ile yoklama
          </h2>
        </div>

        {activeSession ? (
          activeSession.alreadyAttended ? (
            <div className="flex flex-col gap-4 bg-success-container/60 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-success">
                  <MaterialIcon name="check_circle" className="text-xl" filled />
                  <span>Katılım kaydedildi</span>
                </div>
                <p className="mt-2 text-sm text-on-surface-variant">
                  {attendanceSlotLabel(activeSession)} için tekrar QR okutmanız gerekmez.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4 px-5 pb-5 pt-3 sm:px-6">
              <div className="min-w-0">
                <div className="flex w-fit items-center gap-2 rounded-full bg-success-container px-3 py-1 text-xs font-bold uppercase tracking-wide text-success">
                  <MaterialIcon name="sensors" className="text-lg" />
                  <span>Yoklama şu anda açık</span>
                </div>
                <p className="mt-2 text-sm text-on-surface-variant">
                  {attendanceSlotLabel(activeSession)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsQrModalOpen(true)}
                className="inline-flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-[14px] bg-accent px-5 text-base font-bold text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <MaterialIcon name="qr_code_scanner" className="text-xl" />
                QR Kodunu Tara
              </button>
            </div>
          )
        ) : (
          <div className="flex items-start gap-3 px-5 py-5 sm:px-6">
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-container text-on-surface-variant">
              <MaterialIcon name="qr_code_2" className="text-xl" />
            </div>
            <div>
              <p className="text-sm font-medium text-on-surface">Aktif yoklama yok</p>
              <p className="mt-1 text-sm leading-5 text-on-surface-variant">
                Öğretmeniniz oturumu başlattığında QR okutma düğmesi burada görünür.
              </p>
            </div>
          </div>
        )}
      </section>

      <div>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-[17px] font-bold text-on-surface">Yoklama Geçmişi</h2>
            <p className="text-xs text-on-surface-variant">
              Bu ders için gerçekleştirilen oturumlar ve katılım durumunuz tarih sırasıyla listelenmektedir.
            </p>
          </div>
          <span className="text-xs tabular-nums text-on-surface-variant">
            Toplam {data.history.length} oturum
          </span>
        </div>

        <div className="hidden overflow-hidden rounded-[20px] border border-line bg-surface-container-lowest sm:block">
          <Table ariaLabel="Ders yoklama geçmişi">
            <TableHead>
              <Th>Hafta / Oturum</Th>
              <Th>Tarih & Saat</Th>
              <Th>Durum</Th>
              <Th>Kayıt / Kaynak</Th>
            </TableHead>
            <TableBody>
              {data.history.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-sm text-on-surface-variant">
                    <MaterialIcon name="history_toggle_off" className="text-3xl text-outline-variant mx-auto" />
                    <p className="mt-2 font-medium text-on-surface">Henüz yoklama oturumu yapılmamış</p>
                    <p className="text-xs text-on-surface-variant">
                      Öğretmeniniz yoklama başlattığında oturum kayıtları burada görünecektir.
                    </p>
                  </td>
                </tr>
              ) : (
                data.history.map((session) => {
                  const isAttended = session.isAttended || session.status === "PRESENT";
                  const isActivePending = session.status === "ACTIVE_PENDING";

                  return (
                    <TableRow key={session.sessionId}>
                      <Td>
                        <div className="min-w-0">
                          <span className="font-semibold text-xs text-on-surface">
                            {session.slotType === "CALENDAR_PERIOD" && session.sessionDate
                              ? new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "short" }).format(new Date(session.sessionDate))
                              : `Hafta ${session.weekNumber}`}
                          </span>
                          <span className="block tabular-nums text-[11px] text-on-surface-variant">
                            {session.slotType === "CALENDAR_PERIOD"
                              ? `${session.lessonPeriod}. Ders`
                              : `${session.sessionIndexInWeek}. Oturum`}
                          </span>
                        </div>
                      </Td>

                      <Td>
                        <span className="tabular-nums text-xs text-on-surface block" suppressHydrationWarning>
                          {formatDateTime(session.startedAt)}
                        </span>
                        {session.sessionStatus === "ACTIVE" && (
                          <span className="text-[10px] font-semibold text-success">
                            Oturum Devam Ediyor
                          </span>
                        )}
                      </Td>

                      <Td>
                        {isAttended ? (
                          <Badge variant="success" className="gap-1">
                            <MaterialIcon name="check_circle" className="text-xs" />
                            Katıldı
                          </Badge>
                        ) : isActivePending ? (
                          <Badge variant="warning" className="gap-1">
                            <MaterialIcon name="hourglass_top" className="text-xs" />
                            Yoklama Açık
                          </Badge>
                        ) : (
                          <Badge variant="error" className="gap-1">
                            <MaterialIcon name="cancel" className="text-xs" />
                            Devamsız
                          </Badge>
                        )}
                      </Td>

                      <Td>
                        <div className="text-xs text-on-surface-variant">
                          {session.source ? (
                            <span className="inline-flex items-center gap-1 font-medium text-on-surface">
                              <MaterialIcon
                                name={session.source.includes("QR") ? "qr_code" : "edit_note"}
                                className="text-sm text-on-surface-variant"
                              />
                              {session.source}
                            </span>
                          ) : (
                            <span className="text-on-surface-variant">
                              {!isAttended ? "Katılım sağlanmadı" : "-"}
                            </span>
                          )}
                          {session.note && (
                            <p className="mt-0.5 text-[11px] text-on-surface-variant italic">
                              {session.note}
                            </p>
                          )}
                        </div>
                      </Td>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        <div className="block overflow-hidden rounded-[20px] border border-line bg-surface-container-lowest sm:hidden">
          {data.history.length === 0 ? (
            <div className="p-8 text-center text-sm text-on-surface-variant">
              <MaterialIcon name="history_toggle_off" className="text-3xl text-outline-variant mx-auto" />
              <p className="mt-2 font-medium text-on-surface">Henüz yoklama oturumu yapılmamış</p>
            </div>
          ) : (
            data.history.map((session) => {
              const isAttended = session.isAttended || session.status === "PRESENT";
              const isActivePending = session.status === "ACTIVE_PENDING";

              return (
                <div
                  key={session.sessionId}
                  className="space-y-2.5 border-b border-line-soft px-4 py-4 last:border-b-0"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-on-surface">
                        {attendanceSlotLabel(session)}
                      </h4>
                      <span className="tabular-nums text-[11px] text-on-surface-variant block mt-0.5" suppressHydrationWarning>
                        {formatDateTime(session.startedAt)}
                      </span>
                    </div>

                    {isAttended ? (
                      <Badge variant="success" className="gap-1">
                        <MaterialIcon name="check_circle" className="text-xs" />
                        Katıldı
                      </Badge>
                    ) : isActivePending ? (
                      <Badge variant="warning" className="gap-1">
                        <MaterialIcon name="hourglass_top" className="text-xs" />
                        Yoklama Açık
                      </Badge>
                    ) : (
                      <Badge variant="error" className="gap-1">
                        <MaterialIcon name="cancel" className="text-xs" />
                        Devamsız
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between text-xs text-on-surface-variant border-t border-line-soft pt-2">
                    <span>
                      Kaynak: <strong className="text-on-surface">{session.source ?? (!isAttended ? "Katılmadı" : "-")}</strong>
                    </span>
                    {session.note && (
                      <span className="text-on-surface-variant italic text-[11px]">
                        {session.note}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <StudentQrModal
        open={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        targetCourseId={course.id}
        targetCourseName={course.name}
        targetCourseCode={course.code}
        onSuccess={handleQrScanSuccess}
      />
    </div>
  );
}
