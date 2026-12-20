"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { MaterialIcon } from "@/components/ui/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Table, TableBody, TableHead, TableRow, Th, Td } from "@/components/ui/table";
import type { QrScanActionType, QrScanResult } from "@/generated/prisma/client";

export type LogItem = {
  id: string;
  courseId: string | null;
  sessionId: string | null;
  enrollmentId: string | null;
  userId: string | null;
  studentName: string | null;
  studentNumber: string | null;
  className: string | null;
  actionType: QrScanActionType;
  scannedBy: string | null;
  scanSource: string | null;
  deviceInfo: string | null;
  ipAddress: string | null;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  distanceMeters: number | null;
  result: QrScanResult;
  resultMessage: string | null;
  userAgent: string | null;
  scannedAt: string | Date;
  course?: { id: string; name: string; code: string } | null;
  session?: {
    id: string;
    slotType: "WEEKLY" | "CALENDAR_PERIOD";
    weekNumber: number | null;
    sessionIndexInWeek: number | null;
    sessionDate: string | Date | null;
    lessonPeriod: number | null;
    status: string;
  } | null;
  user?: { id: string; name: string | null; email: string; image: string | null; schoolNumber: string | null } | null;
};

type CourseOption = {
  id: string;
  name: string;
  code: string;
};

type QrLogsViewProps = {
  initialLogs: LogItem[];
  initialTotal: number;
  initialStats: {
    totalScans: number;
    successCount: number;
    duplicateCount: number;
    failedCount: number;
  };
  courses: CourseOption[];
};

function formatDateTime(dateVal: string | Date) {
  const d = typeof dateVal === "string" ? new Date(dateVal) : dateVal;
  if (isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(d);
}

function formatRelativeTime(dateVal: string | Date) {
  const d = typeof dateVal === "string" ? new Date(dateVal) : dateVal;
  const now = Date.now();
  const diffSec = Math.floor((now - d.getTime()) / 1000);

  if (diffSec < 60) return "Az önce";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} dk önce`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} sa önce`;
  return `${Math.floor(diffSec / 86400)} gün önce`;
}

/** Returns false on SSR and during first client render — prevents Date.now() hydration mismatch */
function useMounted() {
  return useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
}

function getResultBadge(result: QrScanResult) {
  switch (result) {
    case "SUCCESS":
      return { variant: "success" as const, label: "Başarılı", icon: "check_circle" };
    case "FLAGGED":
      return { variant: "warning" as const, label: "İncelemede", icon: "flag" };
    case "DUPLICATE_SCAN":
      return { variant: "warning" as const, label: "Tekrar Okutma", icon: "replay" };
    case "DEVICE_ALREADY_USED":
      return { variant: "critical" as const, label: "Cihaz Tekrarı", icon: "devices" };
    case "OUT_OF_RADIUS":
      return { variant: "error" as const, label: "Konum Dışı", icon: "location_off" };
    case "OUT_OF_NETWORK":
      return { variant: "error" as const, label: "Ağ Dışı", icon: "wifi_off" };
    case "EXPIRED_QR":
      return { variant: "error" as const, label: "Süresi Dolmuş", icon: "timer_off" };
    case "INVALID_QR":
      return { variant: "error" as const, label: "Geçersiz QR", icon: "qr_code_2" };
    case "NOT_ENROLLED":
      return { variant: "error" as const, label: "Kayıtsız Öğrenci", icon: "person_off" };
    case "PHOTO_REQUIRED":
      return { variant: "warning" as const, label: "Fotoğraf Eksik", icon: "no_photography" };
    default:
      return { variant: "critical" as const, label: "Hata", icon: "error" };
  }
}

function getActionTypeBadge(actionType: QrScanActionType) {
  switch (actionType) {
    case "GIRIS":
      return { label: "Giriş", variant: "info" as const };
    case "CIKIS":
      return { label: "Çıkış", variant: "default" as const };
    case "YOKLAMA":
    default:
      return { label: "Yoklama", variant: "code" as const };
  }
}

export function QrLogsView({
  initialLogs,
  initialTotal,
  initialStats,
  courses,
}: QrLogsViewProps) {
  const [logs, setLogs] = useState<LogItem[]>(initialLogs);
  const [total, setTotal] = useState(initialTotal);
  const [stats, setStats] = useState(initialStats);
  const [isPending, startTransition] = useTransition();
  const mounted = useMounted();

  // Filters
  const [search, setSearch] = useState("");
  const [courseId, setCourseId] = useState("");
  const [actionType, setActionType] = useState<string>("");
  const [result, setResult] = useState<string>("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Selected Log for Modal
  const [selectedLog, setSelectedLog] = useState<LogItem | null>(null);

  const totalPages = Math.ceil(total / pageSize) || 1;

  // Refs to always have the latest filter values inside the fetch closure
  const searchRef = useRef(search);
  const courseIdRef = useRef(courseId);
  const actionTypeRef = useRef(actionType);
  const resultRef = useRef(result);
  const startDateRef = useRef(startDate);
  const endDateRef = useRef(endDate);
  const pageSizeRef = useRef(pageSize);

  useEffect(() => { searchRef.current = search; }, [search]);
  useEffect(() => { courseIdRef.current = courseId; }, [courseId]);
  useEffect(() => { actionTypeRef.current = actionType; }, [actionType]);
  useEffect(() => { resultRef.current = result; }, [result]);
  useEffect(() => { startDateRef.current = startDate; }, [startDate]);
  useEffect(() => { endDateRef.current = endDate; }, [endDate]);
  useEffect(() => { pageSizeRef.current = pageSize; }, [pageSize]);

  const fetchLogs = useCallback(
    (targetPage: number) => {
      startTransition(async () => {
        try {
          const params = new URLSearchParams();
          params.set("page", targetPage.toString());
          params.set("pageSize", pageSizeRef.current.toString());
          const s = searchRef.current.trim();
          if (s) params.set("search", s);
          if (courseIdRef.current) params.set("courseId", courseIdRef.current);
          if (actionTypeRef.current) params.set("actionType", actionTypeRef.current);
          if (resultRef.current) params.set("result", resultRef.current);
          if (startDateRef.current) params.set("startDate", startDateRef.current);
          if (endDateRef.current) params.set("endDate", endDateRef.current);

          const res = await fetch(`/api/attendance/logs?${params.toString()}`);
          if (!res.ok) throw new Error("Loglar yüklenemedi");
          const json = (await res.json()) as {
            data?: {
              logs: LogItem[];
              pagination: { total: number };
              stats: { totalScans: number; successCount: number; duplicateCount: number; failedCount: number };
            };
          };
          if (json.data) {
            setLogs(json.data.logs);
            setTotal(json.data.pagination.total);
            setStats(json.data.stats);
            setPage(targetPage);
          }
        } catch (err) {
          console.error("Log getirme hatası:", err);
        }
      });
    },
    [],
  );

  // Re-fetch when filters or pageSize change — always reset to page 1
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchLogs(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search, courseId, actionType, result, startDate, endDate, pageSize, fetchLogs]);

  // Re-fetch when page changes (triggered by pagination buttons)
  const prevPageRef = useRef(page);
  useEffect(() => {
    if (prevPageRef.current !== page) {
      prevPageRef.current = page;
      fetchLogs(page);
    }
  }, [page, fetchLogs]);

  function handlePrevPage() {
    if (page > 1 && !isPending) setPage((p) => p - 1);
  }

  function handleNextPage() {
    if (page < totalPages && !isPending) setPage((p) => p + 1);
  }

  function handleResetFilters() {
    setSearch("");
    setCourseId("");
    setActionType("");
    setResult("");
    setStartDate("");
    setEndDate("");
    setPage(1);
  }

  const hasActiveFilters =
    Boolean(search) ||
    Boolean(courseId) ||
    Boolean(actionType) ||
    Boolean(result) ||
    Boolean(startDate) ||
    Boolean(endDate);

  return (
    <div className="space-y-6">
      {/* İstatistikler */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-[20px] border border-line bg-surface-container-lowest p-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-on-surface-variant">Toplam Okutma</span>
            <span className="grid size-8 place-items-center rounded-lg bg-surface-container text-on-surface-variant">
              <MaterialIcon name="qr_code_scanner" className="text-base" />
            </span>
          </div>
          <p className="mt-3 font-display text-[28px] leading-none font-semibold tabular-nums text-on-surface">
            {stats.totalScans}
          </p>
          <span className="mt-1.5 block text-xs text-on-surface-variant">Tüm oturumlar genelinde</span>
        </div>

        <div className="rounded-[20px] border border-line bg-surface-container-lowest p-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-on-surface-variant">Başarılı Okutma</span>
            <span className="grid size-8 place-items-center rounded-lg bg-success-container text-success">
              <MaterialIcon name="check_circle" className="text-base" />
            </span>
          </div>
          <p className="mt-3 font-display text-[28px] leading-none font-semibold tabular-nums text-on-surface">
            {stats.successCount}
          </p>
          <span className="mt-1.5 block text-xs text-on-surface-variant">
            %{stats.totalScans > 0 ? Math.round((stats.successCount / stats.totalScans) * 100) : 0} başarı oranı
          </span>
        </div>

        <div className="rounded-[20px] border border-line bg-surface-container-lowest p-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-on-surface-variant">Tekrar Okutma</span>
            <span className="grid size-8 place-items-center rounded-lg bg-warning-container text-warning">
              <MaterialIcon name="replay" className="text-base" />
            </span>
          </div>
          <p className="mt-3 font-display text-[28px] leading-none font-semibold tabular-nums text-on-surface">
            {stats.duplicateCount}
          </p>
          <span className="mt-1.5 block text-xs text-on-surface-variant">Tekrar denemeler</span>
        </div>

        <div className="rounded-[20px] border border-line bg-surface-container-lowest p-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-on-surface-variant">Hatalı / Engellenen</span>
            <span className="grid size-8 place-items-center rounded-lg bg-error-container text-error">
              <MaterialIcon name="block" className="text-base" />
            </span>
          </div>
          <p className="mt-3 font-display text-[28px] leading-none font-semibold tabular-nums text-on-surface">
            {stats.failedCount}
          </p>
          <span className="mt-1.5 block text-xs text-on-surface-variant">Konum, ağ veya süre ihlali</span>
        </div>
      </div>

      {/* Filtre ve Arama Alanı */}
      <div className="rounded-[20px] border border-line bg-surface-container-lowest p-5 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Hızlı Arama */}
          <div className="relative flex-1">
            <MaterialIcon
              name="search"
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-lg pointer-events-none"
            />
            <input
              type="text"
              placeholder="Öğrenci adı, soyadı veya öğrenci numarası ile hızlı ara..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-outline bg-surface-container-low/50 py-2.5 pl-10 pr-4 text-sm text-on-surface placeholder:text-on-surface-variant transition-colors focus:border-ink focus:bg-white focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface-variant"
              >
                <MaterialIcon name="close" className="text-base" />
              </button>
            )}
          </div>

          {/* Sınıf / Ders Seçici */}
          <div className="flex items-center gap-2">
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="rounded-xl border border-line bg-surface-container-low/50 px-3.5 py-2.5 text-xs font-medium text-on-surface transition-colors focus:border-ink focus:bg-white focus:outline-none"
            >
              <option value="">Tüm dersler / sınıflar</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>

            {/* İşlem Türü */}
            <select
              value={actionType}
              onChange={(e) => setActionType(e.target.value)}
              className="rounded-xl border border-line bg-surface-container-low/50 px-3 py-2.5 text-xs font-medium text-on-surface transition-colors focus:border-ink focus:bg-white focus:outline-none"
            >
              <option value="">İşlem Türü: Tümü</option>
              <option value="YOKLAMA">Yoklama</option>
              <option value="GIRIS">Giriş</option>
              <option value="CIKIS">Çıkış</option>
            </select>

            {/* Sonuç Durumu */}
            <select
              value={result}
              onChange={(e) => setResult(e.target.value)}
              className="rounded-xl border border-line bg-surface-container-low/50 px-3 py-2.5 text-xs font-medium text-on-surface transition-colors focus:border-ink focus:bg-white focus:outline-none"
            >
              <option value="">Sonuç: Tümü</option>
              <option value="SUCCESS">Başarılı</option>
              <option value="DUPLICATE_SCAN">Tekrar Okutma</option>
              <option value="OUT_OF_RADIUS">Konum Dışı</option>
              <option value="OUT_OF_NETWORK">Ağ Dışı</option>
              <option value="EXPIRED_QR">Süresi Dolmuş</option>
              <option value="INVALID_QR">Geçersiz QR</option>
              <option value="NOT_ENROLLED">Kayıtsız Öğrenci</option>
              <option value="PHOTO_REQUIRED">Fotoğraf Eksik</option>
            </select>
          </div>
        </div>

        {/* Tarih Aralığı ve Temizleme */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-on-surface-variant">
            <span className="font-medium text-on-surface-variant">Tarih Aralığı:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs text-on-surface focus:border-ink focus:outline-none"
              title="Başlangıç Tarihi"
            />
            <span className="text-on-surface-variant">-</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs text-on-surface focus:border-ink focus:outline-none"
              title="Bitiş Tarihi"
            />
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-container px-2.5 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-container-high transition-colors"
              >
                <MaterialIcon name="filter_alt_off" className="text-sm" />
                Filtreleri Temizle
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-on-surface-variant">
            {isPending && (
              <span className="inline-flex items-center gap-1.5 text-on-surface-variant animate-pulse">
                <MaterialIcon name="sync" className="text-sm animate-spin" />
                Yenileniyor...
              </span>
            )}
            <span className="font-medium text-on-surface tabular-nums">
              Toplam {total} kayıt
            </span>
          </div>
        </div>
      </div>

      {/* Masaüstü Tablo Görünümü */}
      <div className="hidden md:block overflow-hidden rounded-[20px] border border-line bg-surface-container-lowest">
        <Table ariaLabel="Sistem okutma kayıtları">
          <TableHead>
            <Th>Öğrenci</Th>
            <Th>Sınıf / Ders</Th>
            <Th>Tarih & Saat</Th>
            <Th>İşlem Türü</Th>
            <Th>Okutma Kaynağı</Th>
            <Th>Konum / Ağ</Th>
            <Th>İşlem Sonucu</Th>
            <Th className="text-right">Detay</Th>
          </TableHead>
          <TableBody>
            {logs.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-sm text-on-surface-variant">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <MaterialIcon name="search_off" className="text-3xl text-on-surface-variant" />
                    <p className="font-medium text-on-surface">Kayıt bulunamadı</p>
                    <p className="text-xs text-on-surface-variant">
                      {hasActiveFilters
                        ? "Uyguladığınız filtre kriterlerine uygun QR okutma kaydı yok."
                        : "Henüz sisteme kaydedilmiş bir QR okutma işlemi bulunmuyor."}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              logs.map((item) => {
                const resBadge = getResultBadge(item.result);
                const actBadge = getActionTypeBadge(item.actionType);

                return (
                  <TableRow
                    key={item.id}
                    className="hover:bg-surface-container-low/70"
                  >
                    {/* Öğrenci */}
                    <Td>
                      <div className="flex items-center gap-2.5">
                        <div className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-container text-xs font-semibold text-on-surface border border-line">
                          {item.studentName
                            ? item.studentName.slice(0, 2).toLocaleUpperCase("tr-TR")
                            : "ÖG"}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-on-surface">
                            {item.studentName ?? "Bilinmeyen Öğrenci"}
                          </p>
                          <span className="tabular-nums text-[11px] text-on-surface-variant">
                            {item.studentNumber ? `No: ${item.studentNumber}` : "-"}
                          </span>
                        </div>
                      </div>
                    </Td>

                    {/* Sınıf / Ders */}
                    <Td>
                      <div className="min-w-0">
                        {item.course ? (
                          <span className="inline-flex items-center gap-1 rounded bg-surface-container px-1.5 py-0.5 tabular-nums text-[11px] font-medium text-on-surface">
                            {item.course.code}
                          </span>
                        ) : (
                          <span className="text-[11px] text-on-surface-variant tabular-nums">
                            {item.className ?? "-"}
                          </span>
                        )}
                        <p className="mt-0.5 truncate text-[11px] text-on-surface-variant max-w-[140px]">
                          {item.course?.name ?? ""}
                        </p>
                      </div>
                    </Td>

                    {/* Tarih & Saat */}
                    <Td>
                      <div className="min-w-0">
                        <span className="block tabular-nums text-xs text-on-surface" suppressHydrationWarning>
                          {formatDateTime(item.scannedAt)}
                        </span>
                        <span className="text-[11px] text-on-surface-variant" suppressHydrationWarning>
                          {mounted ? formatRelativeTime(item.scannedAt) : ""}
                        </span>
                      </div>
                    </Td>

                    {/* İşlem Türü */}
                    <Td>
                      <Badge variant={actBadge.variant}>{actBadge.label}</Badge>
                    </Td>

                    {/* Okutma Kaynağı */}
                    <Td>
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-on-surface">
                          <MaterialIcon
                            name={item.scanSource?.includes("Telefon") ? "smartphone" : "photo_camera"}
                            className="text-sm text-on-surface-variant"
                          />
                          {item.scanSource ?? "Kamera"}
                        </span>
                        <p className="truncate text-[11px] text-on-surface-variant max-w-[150px]" title={item.deviceInfo ?? ""}>
                          {item.deviceInfo ?? "Web Cihazı"}
                        </p>
                      </div>
                    </Td>

                    {/* Konum / IP */}
                    <Td>
                      <div className="min-w-0">
                        {item.location ? (
                          <span className="inline-flex items-center gap-1 text-xs text-on-surface" title={item.location}>
                            <MaterialIcon name="location_on" className="text-sm text-success shrink-0" />
                            <span className="truncate max-w-[130px]">{item.location}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-on-surface-variant">
                            <MaterialIcon name="lan" className="text-sm text-on-surface-variant" />
                            {item.ipAddress ?? "IP Kayıtsız"}
                          </span>
                        )}
                      </div>
                    </Td>

                    {/* İşlem Sonucu */}
                    <Td>
                      <Badge variant={resBadge.variant} className="inline-flex items-center gap-1">
                        <MaterialIcon name={resBadge.icon} className="text-xs" />
                        {resBadge.label}
                      </Badge>
                    </Td>

                    {/* İşlem Butonu */}
                    <Td className="text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="size-8 min-h-0 p-0 rounded-lg border border-line text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                        onClick={() => {
                          setSelectedLog(item);
                        }}
                        title="Tüm detayları incele"
                        aria-label={`${item.studentName ?? "Bilinmeyen öğrenci"} kaydının detaylarını aç`}
                      >
                        <MaterialIcon name="visibility" className="text-base" />
                      </Button>
                    </Td>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Mobil Kart Görünümü */}
      <div className="block md:hidden space-y-3">
        {logs.length === 0 ? (
          <div className="rounded-[20px] border border-line bg-surface-container-lowest p-8 text-center text-sm text-on-surface-variant">
            <MaterialIcon name="search_off" className="text-3xl text-on-surface-variant mx-auto" />
            <p className="mt-2 font-medium text-on-surface">Kayıt bulunamadı</p>
            <p className="mt-1 text-xs text-on-surface-variant">Filtre kriterlerinizi değiştirip tekrar deneyin.</p>
          </div>
        ) : (
          logs.map((item) => {
            const resBadge = getResultBadge(item.result);
            const actBadge = getActionTypeBadge(item.actionType);

            return (
              <button
                type="button"
                key={item.id}
                onClick={() => setSelectedLog(item)}
                className="w-full cursor-pointer space-y-2.5 rounded-[20px] border border-line bg-surface-container-lowest p-4 text-left transition-colors hover:bg-surface-container-low active:bg-surface-container"
                aria-label={`${item.studentName ?? "Bilinmeyen öğrenci"} kaydının detaylarını aç`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="grid size-8 place-items-center rounded-full bg-surface-container text-xs font-semibold text-on-surface border border-line">
                      {item.studentName ? item.studentName.slice(0, 2).toLocaleUpperCase("tr-TR") : "ÖG"}
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-on-surface">{item.studentName ?? "Bilinmeyen Öğrenci"}</h3>
                      <span className="tabular-nums text-[11px] text-on-surface-variant">
                        {item.studentNumber ? `No: ${item.studentNumber}` : "-"}
                      </span>
                    </div>
                  </div>
                  <Badge variant={resBadge.variant} className="inline-flex items-center gap-1 text-[10px]">
                    <MaterialIcon name={resBadge.icon} className="text-xs" />
                    {resBadge.label}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center justify-between text-xs text-on-surface-variant gap-1 border-t border-line-soft pt-2">
                  <div className="flex items-center gap-1.5">
                    <Badge variant={actBadge.variant}>{actBadge.label}</Badge>
                    <span className="tabular-nums text-[11px] text-on-surface-variant">
                      {item.course?.code ?? item.className ?? "Ders"}
                    </span>
                  </div>
                  <span className="tabular-nums text-[11px] text-on-surface-variant">
                    {formatDateTime(item.scannedAt)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
                  <span className="truncate max-w-[200px]">{item.deviceInfo ?? item.scanSource}</span>
                  <span className="text-on-surface font-medium hover:underline inline-flex items-center gap-0.5">
                    Detay <MaterialIcon name="chevron_right" className="text-sm" />
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Sayfalama (Pagination) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-line pt-4">
        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
          <span>Sayfa başına kayıt:</span>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="rounded-lg border border-line bg-white px-2 py-1 text-xs font-medium text-on-surface focus:border-ink focus:outline-none"
          >
            <option value={10}>10</option>
            <option value={20}>20</option>
            <option value={50}>50</option>
          </select>
          <span className="text-on-surface-variant">|</span>
          <span>
            {total === 0 ? "0" : (page - 1) * pageSize + 1} - {Math.min(page * pageSize, total)} / {total} kayıt
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={page <= 1 || isPending}
            onClick={handlePrevPage}
            className="border border-line text-xs shadow-none px-3"
          >
            <MaterialIcon name="chevron_left" className="text-base mr-1" /> Önceki
          </Button>

          <span className="px-2 text-xs font-medium text-on-surface">
            {page} / {totalPages}
          </span>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={page >= totalPages || isPending}
            onClick={handleNextPage}
            className="border border-line text-xs shadow-none px-3"
          >
            Sonraki <MaterialIcon name="chevron_right" className="text-base ml-1" />
          </Button>
        </div>
      </div>

      {/* Güvenlik ve Silinemezlik Bildirimi */}
      <div className="rounded-xl border border-line/70 bg-surface-container-low/60 p-4 flex items-start gap-3">
        <MaterialIcon name="verified_user" className="text-on-surface-variant text-lg mt-0.5 shrink-0" />
        <div className="text-xs text-on-surface-variant">
          <p className="font-semibold text-on-surface">Güvenlik ve Denetim Kaydı</p>
          <p className="mt-0.5">
            Öğrencilerin QR okutma denemeleri sistem tarafından otomatik mühürlenir. Yanlışlıkla veri kaybını önlemek ve yasal/kurumsal denetim standartlarına uyum sağlamak amacıyla log kayıtları öğretmenler tarafından silinemez veya değiştirilemez.
          </p>
        </div>
      </div>

      {/* Detay Modalı (Modal) */}
      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title="QR Okutma Log Detayı"
        description="Öğrencinin QR tarama anına ait teknik ve konumsal denetim bilgileri."
      >
        {selectedLog && (
          <div className="space-y-5 text-sm">
            {/* Durum Özeti Başlığı */}
            <div className="rounded-xl border border-line bg-surface-container-low/80 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-white border border-line text-lg">
                  <MaterialIcon
                    name={getResultBadge(selectedLog.result).icon}
                    className={
                      selectedLog.result === "SUCCESS"
                        ? "text-success"
                        : selectedLog.result === "DUPLICATE_SCAN"
                          ? "text-warning"
                          : "text-error"
                    }
                  />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-on-surface">
                      {getResultBadge(selectedLog.result).label}
                    </h3>
                    <Badge variant={getActionTypeBadge(selectedLog.actionType).variant}>
                      {getActionTypeBadge(selectedLog.actionType).label}
                    </Badge>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {selectedLog.resultMessage ?? "İşlem detay açıklaması bulunmuyor."}
                  </p>
                </div>
              </div>

              <div className="text-right">
                <span className="block tabular-nums text-xs font-semibold text-on-surface" suppressHydrationWarning>
                  {formatDateTime(selectedLog.scannedAt)}
                </span>
                <span className="text-[11px] text-on-surface-variant" suppressHydrationWarning>
                  {mounted ? formatRelativeTime(selectedLog.scannedAt) : ""}
                </span>
              </div>
            </div>

            {/* Bölümler Grid */}
            <div className="grid gap-4 sm:grid-cols-2">
              {/* Öğrenci Bilgileri */}
              <div className="rounded-2xl border border-line bg-surface-container-lowest p-4 space-y-2.5">
                <div className="flex items-center gap-2 border-b border-line-soft pb-2">
                  <MaterialIcon name="person" className="text-base text-on-surface-variant" />
                  <h4 className="text-xs font-semibold text-on-surface uppercase tracking-wider">
                    Öğrenci Bilgileri
                  </h4>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Adı Soyadı:</span>
                    <strong className="text-on-surface">{selectedLog.studentName ?? "-"}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Öğrenci Numarası:</span>
                    <strong className="tabular-nums text-on-surface">{selectedLog.studentNumber ?? "-"}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Sistem E-postası:</span>
                    <span className="text-on-surface">{selectedLog.user?.email ?? "-"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Okutmayı Yapan:</span>
                    <span className="text-on-surface">{selectedLog.scannedBy ?? "-"}</span>
                  </div>
                </div>
              </div>

              {/* Ders ve Oturum Bilgileri */}
              <div className="rounded-2xl border border-line bg-surface-container-lowest p-4 space-y-2.5">
                <div className="flex items-center gap-2 border-b border-line-soft pb-2">
                  <MaterialIcon name="school" className="text-base text-on-surface-variant" />
                  <h4 className="text-xs font-semibold text-on-surface uppercase tracking-wider">
                    Ders & Sınıf Bilgileri
                  </h4>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Ders Kodu:</span>
                    <strong className="tabular-nums text-on-surface">
                      {selectedLog.course?.code ?? selectedLog.className ?? "-"}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Ders Adı:</span>
                    <strong className="text-on-surface">{selectedLog.course?.name ?? "-"}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Oturum Bilgisi:</span>
                    <span className="text-on-surface">
                      {selectedLog.session
                        ? selectedLog.session.slotType === "CALENDAR_PERIOD"
                          ? `${selectedLog.session.lessonPeriod}. ders`
                          : `Hafta ${selectedLog.session.weekNumber} · Oturum ${selectedLog.session.sessionIndexInWeek}`
                        : "-"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Oturum Durumu:</span>
                    <span className="text-on-surface">
                      {!selectedLog.session
                        ? "-"
                        : selectedLog.session.status === "ACTIVE"
                          ? "Aktif / Devam Ediyor"
                          : "Kapanmış"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Okutma Kaynağı ve Cihaz */}
              <div className="rounded-2xl border border-line bg-surface-container-lowest p-4 space-y-2.5">
                <div className="flex items-center gap-2 border-b border-line-soft pb-2">
                  <MaterialIcon name="devices" className="text-base text-on-surface-variant" />
                  <h4 className="text-xs font-semibold text-on-surface uppercase tracking-wider">
                    Kaynak & Cihaz Analizi
                  </h4>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Okutma Kaynağı:</span>
                    <span className="font-medium text-on-surface">{selectedLog.scanSource ?? "Kamera"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Cihaz Türü & Tarayıcı:</span>
                    <span className="font-medium text-on-surface">{selectedLog.deviceInfo ?? "-"}</span>
                  </div>
                  <div className="space-y-1 pt-1">
                    <span className="text-on-surface-variant block text-[10px]">User-Agent:</span>
                    <p className="font-mono text-[10px] text-on-surface-variant bg-surface-container-low p-2 rounded border border-line/60 break-all">
                      {selectedLog.userAgent ?? "Kayıtlı değil"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Konum ve Ağ Bilgisi */}
              <div className="rounded-2xl border border-line bg-surface-container-lowest p-4 space-y-2.5">
                <div className="flex items-center gap-2 border-b border-line-soft pb-2">
                  <MaterialIcon name="pin_drop" className="text-base text-on-surface-variant" />
                  <h4 className="text-xs font-semibold text-on-surface uppercase tracking-wider">
                    Konum & Ağ Bilgisi
                  </h4>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">IP Adresi:</span>
                    <strong className="tabular-nums text-on-surface">{selectedLog.ipAddress ?? "Bilinmiyor"}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Konum Özeti:</span>
                    <span className="text-on-surface">{selectedLog.location ?? "Konum verisi yok"}</span>
                  </div>
                  {selectedLog.distanceMeters !== null && selectedLog.distanceMeters !== undefined && (
                    <div className="flex justify-between">
                      <span className="text-on-surface-variant">Okul Merkezine Mesafe:</span>
                      <strong className="text-on-surface tabular-nums">
                        {Math.round(selectedLog.distanceMeters)} metre
                      </strong>
                    </div>
                  )}
                  {selectedLog.accuracyMeters !== null && selectedLog.accuracyMeters !== undefined && (
                    <div className="flex justify-between">
                      <span className="text-on-surface-variant">GPS Hassasiyeti:</span>
                      <span className="text-on-surface tabular-nums">
                        ±{Math.round(selectedLog.accuracyMeters)} metre
                      </span>
                    </div>
                  )}
                  {selectedLog.latitude !== null && selectedLog.longitude !== null && (
                    <div className="flex justify-between">
                      <span className="text-on-surface-variant">GPS Koordinatları:</span>
                      <span className="tabular-nums text-[11px] text-on-surface">
                        {selectedLog.latitude?.toFixed(6)}, {selectedLog.longitude?.toFixed(6)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Alt Kısım Bilgilendirme ve Kapat Butonu */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-line-soft pt-4">
              <div className="flex items-center gap-2 text-[11px] text-on-surface-variant">
                <MaterialIcon name="lock" className="text-sm" />
                <span>Kayıt ID: <span className="font-mono">{selectedLog.id}</span> (Silinemez Salt-Okunur Denetim Kaydı)</span>
              </div>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSelectedLog(null)}
                className="w-full sm:w-auto"
              >
                Kapat
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
