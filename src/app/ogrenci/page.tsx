import Link from "next/link";

import { PageContainer } from "@/components/layout/page-container";
import { StudentProfileSection } from "@/components/student/student-profile-section";
import { ActiveAttendanceBanner } from "@/components/student/active-attendance-banner";
import { AbsenceLimitMeter } from "@/components/student/absence-limit-meter";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { MaterialIcon } from "@/components/ui/icons";
import { StatusMessage } from "@/components/ui/status-message";
import { requireStudent } from "@/lib/auth/authorization";
import { cn } from "@/lib/cn";
import { listStudentCourses } from "@/lib/students/service";
import { getStudentActiveSessions } from "@/lib/attendance/session-service";

type StudentPageProps = {
  searchParams?: Promise<{ uyari?: string }>;
};

export default async function StudentPage({ searchParams }: StudentPageProps) {
  const student = await requireStudent();

  const [enrollments, activeSessions, params] = await Promise.all([
    listStudentCourses(student.id),
    getStudentActiveSessions(student.id),
    searchParams,
  ]);

  const uyari = params?.uyari;
  const isPhotoMissing = !student.image;

  return (
    <PageContainer width="compact" className="grid gap-5 px-5 pt-2 sm:pt-6">
        {uyari === "fotograf_gerekli" && (
          <StatusMessage variant="error" title="Profil fotoğrafı gerekli">
            Yoklamaya katılmak için profil fotoğrafınızı yükleyin.
          </StatusMessage>
        )}

        {uyari === "numara_gerekli" && (
          <StatusMessage variant="error" title="Öğrenci numarası gerekli">
            Yoklamaya katılmak için öğrenci numaranızı doğrulayın.
          </StatusMessage>
        )}

        {isPhotoMissing && !uyari && (
          <StatusMessage variant="warning" title="Profil fotoğrafınız eksik">
            Fotoğraf isteyen derslerin yoklaması için aşağıdaki alandan fotoğrafınızı yükleyin.
          </StatusMessage>
        )}

        <section>
          <h1 className="font-display text-[26px] leading-[1.2] font-semibold tracking-[-0.01em] text-on-surface sm:text-3xl">
            Merhaba, {student.name ?? "öğrenci"}
          </h1>
          <p className="mt-1.5 text-[15px] leading-6 text-on-surface-variant">
            Profil bilgilerinizi yönetin ve ders yoklamalarına katılın.
          </p>
        </section>

        <ActiveAttendanceBanner initialSessions={activeSessions} />

        <StatusMessage variant="warning" title="Geliştirme sürümü" size="compact">
          Gösterilen yoklama verileri test amaçlıdır ve kesin sonuç olarak değerlendirilmemelidir.
        </StatusMessage>

        <section id="dersler" aria-labelledby="dersler-baslik" className="scroll-mt-24">
          <div className="mb-2.5 flex items-baseline justify-between gap-3">
            <h2 id="dersler-baslik" className="text-[17px] font-bold text-on-surface">Derslerim</h2>
            <span className="text-right text-xs text-on-surface-variant">
              Detay ve yoklama geçmişi için derse tıklayın
            </span>
          </div>

          {enrollments.length === 0 ? (
            <EmptyState
              title="Henüz doğrulanmış dersiniz yok"
              description="Öğrenci numaranızı doğruladığınızda dersleriniz ve yoklama kayıtlarınız burada listelenecektir."
            />
          ) : (
            <ul className="flex flex-col gap-2.5">
              {enrollments.map((enrollment) => {
                const activeForCourse = activeSessions.find(
                  (s) => s.courseId === enrollment.course.id,
                );
                const hasPendingActive = activeForCourse && !activeForCourse.alreadyAttended;
                const attendedActive = activeForCourse && activeForCourse.alreadyAttended;
                const limit = enrollment.course.mandatoryAlertLimit;

                return (
                  <li key={enrollment.id}>
                    <Link
                      href={`/ogrenci/ders/${enrollment.course.id}`}
                      className={cn(
                        "block rounded-2xl border bg-surface-container-lowest px-4 py-3.5 transition-colors hover:bg-surface-container-low",
                        enrollment.isFailed || enrollment.isNearLimit ? "border-error-line" : enrollment.limitLevel === "warning" ? "border-warning-line" : "border-line",
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 [overflow-wrap:anywhere]">
                          <p className="flex flex-wrap items-center gap-x-1.5 text-xs font-bold text-on-surface-variant">
                            <span>{enrollment.course.code}</span>
                            {enrollment.isMandatory && <span>· Zorunlu</span>}
                            {hasPendingActive && <span className="text-success">· Yoklama açık</span>}
                            {attendedActive && <span className="text-success">· Katılım kaydedildi</span>}
                          </p>
                          <h3 className="mt-0.5 text-[15px] font-semibold text-on-surface">
                            {enrollment.course.name}
                          </h3>
                        </div>
                        {enrollment.isFailed ? (
                          <Badge variant="error" className="shrink-0 gap-1">
                            <MaterialIcon name="cancel" className="text-sm" />
                            Kaldın ({enrollment.absentCount}/{limit})
                          </Badge>
                        ) : enrollment.isNearLimit ? (
                          <Badge variant="error" className="shrink-0 gap-1">
                            <MaterialIcon name="error_outline" className="text-sm" />
                            Kritik (Son 1 Hak)
                          </Badge>
                        ) : limit !== null && enrollment.limitLevel === "warning" ? (
                          <Badge variant="warning" className="shrink-0">
                            Dikkat ({enrollment.absentCount}/{limit})
                          </Badge>
                        ) : limit !== null ? (
                          <Badge variant="success" className="shrink-0">
                            Güvenli ({enrollment.absentCount}/{limit})
                          </Badge>
                        ) : (
                          <Badge variant="default" className="shrink-0">
                            %{enrollment.attendanceRate} Katılım
                          </Badge>
                        )}
                      </div>

                      {limit !== null && enrollment.limitLevel !== "none" && (
                        <AbsenceLimitMeter
                          absenceCount={enrollment.absentCount}
                          limit={limit}
                          level={enrollment.limitLevel}
                          isFailed={enrollment.isFailed}
                          compact
                          className="mt-3"
                        />
                      )}

                      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-on-surface-variant">
                        <span>
                          Katılım: <strong className="font-semibold text-on-surface tabular-nums">{enrollment.attendedCount} / {enrollment.totalClosedSessions}</strong> oturum
                        </span>
                        <span>
                          Devamsızlık: <strong className={cn("font-semibold tabular-nums", enrollment.isFailed || enrollment.isAtLimit ? "text-error" : "text-on-surface")}>{enrollment.absentCount}</strong> oturum
                          {limit !== null && <span> (Sınır: {limit})</span>}
                        </span>
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div id="profil" className="scroll-mt-24">
          <StudentProfileSection student={student} />
        </div>
    </PageContainer>
  );
}
