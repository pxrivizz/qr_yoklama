import Link from "next/link";
import Image from "next/image";

import { PageContainer } from "@/components/layout/page-container";
import { YdoAbsenceEditor } from "@/components/teacher/ydo-absence-editor";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MaterialIcon } from "@/components/ui/icons";
import { Table, TableBody, TableHead, TableRow, Td, Th } from "@/components/ui/table";
import type { AttendanceStatus } from "@/generated/prisma/enums";
import { getCourseAttendanceReport } from "@/lib/attendance/report-service";
import { cn } from "@/lib/cn";
import { courseAccessWhere } from "@/lib/courses/permissions";
import { prisma } from "@/lib/db";
import { requireTeacher } from "@/lib/auth/authorization";
import { isYdoPhase, YDO_FIRST_PHASE, ydoPhaseLongLabel } from "@/lib/ydo/absence";

const statusLabels: Record<AttendanceStatus, string> = {
  PRESENT: "Var",
  ABSENT: "Yok",
  LATE: "Geç",
  EXCUSED: "Mazeretli",
  FLAGGED: "İncelemede",
};

const statusClasses: Record<AttendanceStatus, string> = {
  PRESENT: "bg-success-container text-success",
  ABSENT: "bg-error-container text-on-error-container",
  LATE: "bg-warning-line text-on-warning-container",
  EXCUSED: "bg-surface-container text-on-surface",
  FLAGGED: "bg-surface-container text-on-surface",
};



function sessionDate(date: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function sessionTitle(session: {
  slotType: "WEEKLY" | "CALENDAR_PERIOD";
  weekNumber: number | null;
  sessionIndexInWeek: number | null;
  sessionDate: Date | null;
  lessonPeriod: number | null;
}) {
  if (session.slotType === "CALENDAR_PERIOD" && session.lessonPeriod) {
    return session.weekNumber ? `H${session.weekNumber} · ${session.lessonPeriod}. Ders` : `${session.lessonPeriod}. Ders`;
  }
  return `H${session.weekNumber} · O${session.sessionIndexInWeek}`;
}

export default async function AttendanceReportPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const teacher = await requireTeacher();

  const { courseId } = await params;
  const report = await getCourseAttendanceReport(teacher.id, courseId);
  const isYdo = isYdoPhase(report.course.ydoPhase);
  const isFirstShuffle = report.course.ydoPhase === YDO_FIRST_PHASE;
  const canEditYdo = Boolean(
    isYdo &&
      (await prisma.course.findFirst({
        where: { id: courseId, ...courseAccessWhere(teacher.id, "COURSE_MANAGE") },
        select: { id: true },
      })),
  );

  return (
    <PageContainer width="wide">
        <Link
          href={`/ogretmen/ders/${courseId}`}
          className="inline-flex items-center gap-1 font-label-sm text-label-sm text-on-surface-variant transition-colors duration-200 hover:text-on-surface"
        >
          <MaterialIcon name="arrow_back" /> Ders ayarları
        </Link>

        <div className="mt-4 flex flex-col gap-4 border-b border-outline-variant/60 pb-5 sm:flex-row sm:items-end sm:justify-between sm:pb-6">
          <div>
            <p className="text-[13px] font-semibold text-on-surface-variant">{report.course.code}</p>
            <h1 className="mt-1 font-h1 text-h1 text-on-surface">{isYdo ? "Devamsızlık" : "Yoklama raporu"}</h1>
            <p className="mt-2 font-body-md text-body-md text-on-surface-variant">
              {report.course.name}
              {isYdo
                ? ` · ${ydoPhaseLongLabel(report.course.ydoPhase)}`
                : " · öğrenci ve oturum bazlı katılım görünümü"}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink
              href={`/api/courses/${courseId}/attendance/export`}
              variant="primary"
              className="btn-lift gap-2"
              download
            >
              <MaterialIcon name="download" /> Excel ile dışa aktar
            </ButtonLink>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-x-8 gap-y-3 border-y border-outline-variant/60 py-4 font-body-md text-body-md text-on-surface-variant">
          <span><strong className="text-on-surface">{report.summary.sessionCount}</strong> tamamlanan oturum</span>
          <span><strong className="text-on-surface">{report.summary.studentCount}</strong> öğrenci</span>
          <span><strong className="text-on-surface">%{report.summary.averageAttendanceRate}</strong> ortalama katılım</span>
          <span className={report.summary.alertCount > 0 ? "text-error" : undefined}>
            <strong>{report.summary.alertCount}</strong> eşik uyarısı
          </span>
        </div>

        {report.sessions.length === 0 && !isYdo ? (
          <Card className="mt-5">
            <EmptyState
              title="Henüz tamamlanmış yoklama yok"
              description="İlk QR veya manuel yoklamayı tamamladığınızda öğrenci katılımları burada karşılaştırmalı olarak görünür."
              action={{ label: "Manuel yoklama al", href: `/ogretmen/ders/${courseId}/manuel` }}
            />
          </Card>
        ) : report.rows.length === 0 ? (
          <Card className="mt-5">
            <EmptyState
              title="Dersin öğrenci listesi boş"
              description="Rapor oluşturabilmek için ders ayarlarından Excel öğrenci listesini yükleyin."
              action={{ label: "Öğrenci listesine git", href: `/ogretmen/ders/${courseId}` }}
            />
          </Card>
        ) : (
          <Card className="mt-5 overflow-hidden">
            <div className="border-b border-outline-variant px-4 py-4 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:px-5">
              <div>
                <h2 className="text-[17px] font-bold text-on-surface">Öğrenci katılımları</h2>
                <p className="mt-1 font-body-md text-body-md text-on-surface-variant">
                  Kapalı QR oturumunda kaydı olmayan öğrenci “Yok” kabul edilir.
                </p>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-0 sm:justify-end">
                {isYdo && !isFirstShuffle ? (
                  <Badge variant="info">Yıllık hak 0. Shuffle&apos;dan gelir</Badge>
                ) : report.course.mandatoryAlertLimit !== null && (
                  <Badge variant="warning">
                    {isYdo
                      ? `Yıllık devamsızlık hakkı: ${report.course.mandatoryAlertLimit} ders saati`
                      : `Devamsızlık hakkı: ${report.course.mandatoryAlertLimit} yoklama`}
                  </Badge>
                )}
                <ButtonLink href={`/ogretmen/ders/${courseId}/manuel`} variant="primary" size="sm">
                  Manuel yoklama al
                </ButtonLink>
              </div>
            </div>
            <Table ariaLabel="Ders yoklama raporu">
              <TableHead>
                <Th className="sticky left-0 z-10 min-w-56 bg-surface-container-low">Öğrenci</Th>
                {isYdo && (
                  <>
                    <Th className="min-w-32 text-center">Devreden (saat)</Th>
                    <Th className="min-w-32 text-center">Bu shuffle&apos;daki (saat)</Th>
                  </>
                )}
                {report.sessions.map((attendanceSession) => (
                  <Th key={attendanceSession.id} className="min-w-24 text-center normal-case tracking-normal">
                    <span className="block text-on-surface">{sessionTitle(attendanceSession)}</span>
                    <span className="mt-0.5 block whitespace-nowrap font-normal">
                      {sessionDate(attendanceSession.sessionDate ?? attendanceSession.startedAt)}
                    </span>
                  </Th>
                ))}
                <Th className="text-center">{isYdo ? "Yıllık toplam (saat)" : "Katılmadı"}</Th>
                {isYdo && <Th className="min-w-36 text-center">Yıllık hak · kalan</Th>}
                <Th className="min-w-28 text-center">Toplam katılım</Th>
              </TableHead>
              <TableBody>
                {report.rows.map((row) => (
                  <TableRow key={row.id} className={row.alert ? "bg-error-container/25" : undefined}>
                    <Td className="sticky left-0 z-[1] min-w-56 bg-surface-container-lowest group-hover:bg-surface-container-low">
                      <div className="flex items-center gap-3">
                        <div className="relative h-10 w-10 flex-shrink-0 overflow-hidden rounded-full border border-outline-variant bg-surface-container flex items-center justify-center">
                          {row.matchedUser?.image ? (
                            <Image
                              src={row.matchedUser.image}
                              alt={row.fullNameOnList}
                              width={40}
                              height={40}
                              unoptimized
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <MaterialIcon name="person" className="text-xl text-on-surface-variant" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-on-surface">{row.fullNameOnList}</p>
                          <p className="mt-0.5 font-label-sm text-label-sm text-on-surface-variant">{row.schoolNumberOnList}</p>
                        </div>
                        {row.alert && <Badge variant="warning" className="flex-shrink-0">Sınırda</Badge>}
                      </div>
                    </Td>
                    {isYdo && (
                      <>
                        <Td className="text-center tabular-nums">
                          {canEditYdo && row.ydo ? (
                            <YdoAbsenceEditor
                              courseId={courseId}
                              enrollmentId={row.id}
                              studentName={row.fullNameOnList}
                              field="carried"
                              hours={row.ydo.carried}
                              canReset={row.ydoCarriedOverride != null}
                            />
                          ) : (
                            row.ydo?.carried ?? 0
                          )}
                        </Td>
                        <Td className="text-center tabular-nums">
                          {canEditYdo && row.ydo ? (
                            <YdoAbsenceEditor
                              courseId={courseId}
                              enrollmentId={row.id}
                              studentName={row.fullNameOnList}
                              field="local"
                              hours={row.ydo.local}
                            />
                          ) : (
                            row.ydo?.local ?? 0
                          )}
                        </Td>
                      </>
                    )}
                    {row.statuses.map((status, index) => (
                      <Td key={`${row.id}-${report.sessions[index]?.id}`} className="text-center">
                        <span className={cn("inline-flex min-w-14 justify-center rounded-full px-2 py-1 font-label-sm text-label-sm", statusClasses[status])}>
                          {statusLabels[status]}
                        </span>
                      </Td>
                    ))}
                    <Td className="text-center tabular-nums text-error">{row.absentCount}</Td>
                    {isYdo && (
                      <Td className="text-center tabular-nums">
                        {canEditYdo && !isFirstShuffle && !row.ydoSourceEnrollmentId ? (
                          <YdoAbsenceEditor
                            courseId={courseId}
                            enrollmentId={row.id}
                            studentName={row.fullNameOnList}
                            field="yearlyLimit"
                            hours={row.ydo?.yearlyLimit ?? null}
                          />
                        ) : row.ydo?.yearlyLimit != null ? (
                          <span className="whitespace-nowrap">
                            {row.ydo.yearlyLimit}
                            <span className="ml-1.5 text-on-surface-variant">· kalan {row.ydo.remaining}</span>
                          </span>
                        ) : (
                          <span className="text-on-surface-variant">Girilmedi</span>
                        )}
                      </Td>
                    )}
                    <Td className="text-center tabular-nums">
                      <span className="font-medium text-on-surface">
                        {row.presentCount} / {report.summary.sessionCount}
                      </span>
                      <span className="ml-1.5 text-on-surface-variant">%{row.attendanceRate}</span>
                    </Td>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
    </PageContainer>
  );
}
