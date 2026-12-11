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
    <PageContainer width="compact" className="grid gap-6">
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

        <ActiveAttendanceBanner initialSessions={activeSessions} />

        <section>
          <h1 className="font-h1 text-h1 text-on-surface">Merhaba, {student.name ?? "öğrenci"}</h1>
          <p className="mt-2 font-body-lg text-body-lg text-on-surface-variant">
            Profil bilgilerinizi yönetin ve ders yoklamalarına katılın.
          </p>
          <StatusMessage variant="warning" title="Geliştirme sürümü" className="mt-4">
            Gösterilen yoklama verileri test amaçlıdır ve kesin sonuç olarak değerlendirilmemelidir.
          </StatusMessage>
        </section>

        <StudentProfileSection student={student} />

        <section>
          <div className="flex items-center justify-between">
            <h2 className="font-h3 text-h3 text-on-surface">Derslerim</h2>
            <span className="text-xs text-on-surface-variant">
              Detay ve yoklama geçmişi için derse tıklayın
            </span>
          </div>

          <div className="mt-3 overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm">
            {enrollments.length === 0 ? (
              <EmptyState
                title="Henüz doğrulanmış dersiniz yok"
                description="Öğrenci numaranızı doğruladığınızda dersleriniz ve yoklama kayıtlarınız burada listelenecektir."
              />
            ) : (
              enrollments.map((enrollment) => {
                const activeForCourse = activeSessions.find(
                  (s) => s.courseId === enrollment.course.id,
                );
                const hasPendingActive = activeForCourse && !activeForCourse.alreadyAttended;
                const attendedActive = activeForCourse && activeForCourse.alreadyAttended;

                return (
                  <Link
                    key={enrollment.id}
                    href={`/ogrenci/ders/${enrollment.course.id}`}
                    className="card-hover flex flex-col gap-3 border-b border-outline-variant px-5 py-4 transition-colors last:border-b-0 hover:bg-surface-container/50 sm:flex-row sm:items-center sm:justify-between group block"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-label-sm text-label-sm font-semibold text-secondary">
                          {enrollment.course.code}
                        </span>
                        {enrollment.isMandatory && (
                          <span className="text-xs font-medium text-primary">
                            Zorunlu
                          </span>
                        )}
                        {hasPendingActive && (
                          <span className="text-xs font-semibold text-emerald-700">
                            Yoklama açık
                          </span>
                        )}
                        {attendedActive && (
                          <span className="text-xs font-medium text-emerald-700">
                            Katılım kaydedildi
                          </span>
                        )}
                      </div>

                      <h3 className="mt-1 font-medium text-on-surface group-hover:text-primary transition-colors flex items-center gap-1">
                        {enrollment.course.name}
                      </h3>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-on-surface-variant">
                        <span>
                          Katılım: <strong className="text-on-surface">{enrollment.attendedCount} / {enrollment.totalClosedSessions}</strong> oturum
                        </span>
                        <span>•</span>
                        <span>
                          Devamsızlık: <strong className={enrollment.isFailed || enrollment.isAtLimit ? "text-error font-semibold" : "text-on-surface"}>{enrollment.absentCount}</strong> oturum
                          {enrollment.course.mandatoryAlertLimit !== null && (
                            <span className="text-neutral-400"> (Sınır: {enrollment.course.mandatoryAlertLimit})</span>
                          )}
                        </span>
                      </div>
                      {enrollment.course.mandatoryAlertLimit !== null && enrollment.limitLevel !== "none" && (
                        <AbsenceLimitMeter
                          absenceCount={enrollment.absentCount}
                          limit={enrollment.course.mandatoryAlertLimit}
                          level={enrollment.limitLevel}
                          isFailed={enrollment.isFailed}
                          compact
                          className="mt-3 max-w-md"
                        />
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      {enrollment.isFailed ? (
                        <Badge variant="error" className="gap-1 bg-red-100 text-red-900 border-red-300 font-bold px-2.5 py-1">
                          <MaterialIcon name="cancel" className="text-sm text-red-700" />
                          Kaldın ({enrollment.absentCount}/{enrollment.course.mandatoryAlertLimit})
                        </Badge>
                      ) : enrollment.isNearLimit ? (
                        <Badge variant="warning" className="gap-1 px-2.5 py-1 font-medium">
                          <MaterialIcon name="error_outline" className="text-sm" />
                          Kritik (Son 1 Hak)
                        </Badge>
                      ) : enrollment.course.mandatoryAlertLimit !== null ? (
                        <Badge variant="success" className="px-2.5 py-1">
                          Güvenli ({enrollment.absentCount}/{enrollment.course.mandatoryAlertLimit})
                        </Badge>
                      ) : (
                        <Badge variant="default" className="px-2.5 py-1">
                          %{enrollment.attendanceRate} Katılım
                        </Badge>
                      )}

                      <span className="grid size-8 place-items-center rounded-lg text-neutral-400 group-hover:text-neutral-900 group-hover:bg-neutral-100 transition-colors">
                        <MaterialIcon name="chevron_right" className="text-xl" />
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </section>
    </PageContainer>
  );
}
