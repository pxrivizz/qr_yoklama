import { MaterialIcon } from "@/components/ui/icons";
import { formatTurkeyDateTime } from "@/lib/date-time";

type Activity = {
  id: string;
  action: string;
  entityType: string;
  createdAt: Date | string;
  actor: { name: string | null; email: string } | null;
};

type Report = {
  id: string;
  subject: string;
  status: "PENDING" | "IN_PROGRESS" | "FIXED";
  createdAt: Date | string;
  reporter: { name: string | null; email: string };
};

type AdminOverviewProps = {
  stats: {
    teacherCount: number;
    studentCount: number;
    courseCount: number;
    enrollmentCount: number;
    linkedEnrollmentCount: number;
    activeSessionCount: number;
    recentAttendanceCount: number;
  };
  unresolvedReportCount: number;
  recentActivity: Activity[];
  recentReports: Report[];
};

const actionLabels: Record<string, string> = {
  ADMIN_CREATED: "Yönetici hesabı oluşturuldu",
  ADMIN_ROLE_GRANTED: "Yönetici yetkisi verildi",
  ADMIN_ROLE_REVOKED: "Yönetici yetkisi kaldırıldı",
  ADMIN_DELETED: "Yönetici hesabı silindi",
  TEACHER_CREATED: "Öğretmen hesabı oluşturuldu",
  TEACHER_DELETED: "Öğretmen hesabı silindi",
  TEACHER_PASSWORD_RESET: "Öğretmen şifresi yenilendi",
  ADMIN_IMPERSONATION_STARTED: "Öğretmen hesabına geçildi",
  TEACHER_IMPERSONATION_STARTED: "Öğretmen hesabına geçildi",
  ADMIN_IMPERSONATION_ENDED: "Hesap görüntüleme sonlandırıldı",
  COURSE_CREATED: "Yeni ders oluşturuldu",
  COURSE_UPDATED: "Ders bilgileri güncellendi",
  COURSE_ARCHIVED: "Ders arşivlendi",
  COURSE_MEMBER_ASSIGNED: "Derse öğretmen atandı",
  COURSE_MEMBER_ROLE_UPDATED: "Ders yetkisi güncellendi",
  COURSE_MEMBER_REMOVED: "Dersten öğretmen kaldırıldı",
  ENROLLMENTS_IMPORTED: "Öğrenci listesi içe aktarıldı",
  ENROLLMENT_CREATED: "Ders kaydı oluşturuldu",
  ENROLLMENT_UPDATED: "Ders kaydı güncellendi",
  ENROLLMENT_ARCHIVED: "Ders kaydı arşivlendi",
  ENROLLMENT_RESTORED: "Ders kaydı geri yüklendi",
  MANUAL_ATTENDANCE_UPDATED: "Manuel yoklama güncellendi",
  MANUAL_ATTENDANCE_SAVED: "Manuel yoklama kaydedildi",
  SESSION_STARTED: "Yoklama oturumu başlatıldı",
  SESSION_CLOSED: "Yoklama oturumu kapatıldı",
  SESSION_VOIDED: "Yoklama oturumu iptal edildi",
  STUDENT_ENROLLMENTS_MATCHED: "Öğrenci hesapları eşleştirildi",
  STUDENT_PHOTO_UPDATED: "Öğrenci fotoğrafı güncellendi",
  TEACHER_PASSWORD_CHANGED: "Öğretmen şifresi değiştirildi",
};

const reportStatus = {
  PENDING: { label: "Bekliyor", className: "bg-warning-container text-on-warning-container" },
  IN_PROGRESS: { label: "İşlemde", className: "bg-surface-container text-on-surface" },
  FIXED: { label: "Çözüldü", className: "bg-success-container text-success" },
};

export function AdminOverview({ stats, unresolvedReportCount, recentActivity, recentReports }: AdminOverviewProps) {
  const linkedRate = stats.enrollmentCount ? Math.round((stats.linkedEnrollmentCount / stats.enrollmentCount) * 100) : 0;
  const metrics = [
    { label: "Öğretmen", value: stats.teacherCount, icon: "group" },
    { label: "Öğrenci hesabı", value: stats.studentCount, icon: "school" },
    { label: "Ders", value: stats.courseCount, icon: "menu_book" },
    { label: "Ders kaydı", value: stats.enrollmentCount, icon: "assignment" },
  ];

  return (
    <section id="genel-bakis" aria-labelledby="overview-heading" className="scroll-mt-24">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-3xl">
          <h2 id="overview-heading" className="font-h1 text-h1 text-on-surface">Yönetim merkezi</h2>
          <p className="mt-2 text-sm leading-6 text-on-surface-variant">Sistem hareketlerini izleyin, destek taleplerini yönetin ve öğretmen erişimlerini tek yerden kontrol edin.</p>
        </div>
        <a href="#ogretmenler" className="inline-flex min-h-11 w-fit items-center gap-2 rounded-[10px] bg-ink px-4 text-sm font-semibold text-white transition-colors hover:bg-ink-line">
          <MaterialIcon name="person_add" className="text-lg" /> Öğretmen ekle
        </a>
      </div>

      <dl className="mt-7 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map((metric) => (
          <div key={metric.label} className="flex items-center gap-3 rounded-[20px] border border-line bg-surface-container-lowest px-4 py-4 xl:px-5 xl:py-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-container text-on-surface-variant sm:size-11"><MaterialIcon name={metric.icon} className="text-lg sm:text-xl" /></span>
            <div><dt className="text-xs font-medium text-on-surface-variant">{metric.label}</dt><dd className="mt-1 font-display text-[28px] leading-none font-semibold tabular-nums text-on-surface">{metric.value}</dd></div>
          </div>
        ))}
      </dl>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(22rem,0.85fr)]">
        <section className="overflow-hidden rounded-[20px] border border-line bg-surface-container-lowest" aria-labelledby="work-heading">
          <div className="flex items-center justify-between border-b border-line px-4 py-4 sm:px-5">
            <div><h3 id="work-heading" className="text-[17px] font-bold text-on-surface">Bekleyen işler</h3><p className="mt-0.5 text-xs text-on-surface-variant">Öncelikli destek kayıtları ve müdahale durumu</p></div>
            <a href="#destek" className="text-[13px] font-semibold text-on-surface hover:underline hover:underline-offset-4">Tümünü gör</a>
          </div>

          <div className="m-4 flex items-center gap-4 rounded-xl border border-line bg-surface-container-low px-4 py-4 sm:m-5">
            <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${unresolvedReportCount ? "bg-warning-line text-on-warning-container" : "bg-success-container text-success"}`}>
              <MaterialIcon name={unresolvedReportCount ? "support_agent" : "task_alt"} className="text-xl" />
            </span>
            <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-on-surface">{unresolvedReportCount ? `${unresolvedReportCount} açık destek kaydı` : "Açık destek kaydı yok"}</p><p className="mt-0.5 text-xs text-on-surface-variant">{unresolvedReportCount ? "Yanıt bekleyen kayıtları inceleyin." : "Tüm destek talepleri yanıtlandı."}</p></div>
            <a href="#destek" className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-white text-on-surface-variant hover:text-on-surface" aria-label="Destek kayıtlarına git"><MaterialIcon name="arrow_forward" className="text-lg" /></a>
          </div>

          <div className="border-t border-line-soft">
            {recentReports.length === 0 ? <p className="px-4 py-8 text-center text-sm text-on-surface-variant sm:px-5">Henüz destek kaydı bulunmuyor.</p> : (
              <ul className="divide-y divide-line-soft">
                {recentReports.map((report) => {
                  const status = reportStatus[report.status];
                  return <li key={report.id} className="grid gap-2 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-4 sm:px-5">
                    <div className="min-w-0"><p className="truncate text-sm font-medium text-on-surface">{report.subject}</p><p className="mt-0.5 truncate text-xs text-on-surface-variant">{report.reporter.name?.trim() || report.reporter.email}</p></div>
                    <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${status.className}`}>{status.label}</span>
                    <time className="text-xs tabular-nums text-on-surface-variant" dateTime={new Date(report.createdAt).toISOString()}>{formatTurkeyDateTime(report.createdAt)}</time>
                  </li>;
                })}
              </ul>
            )}
          </div>
        </section>

        <div className="space-y-5">
          <section className="rounded-[20px] border border-line bg-surface-container-lowest" aria-labelledby="pulse-heading">
            <div className="flex items-center justify-between border-b border-line px-4 py-4 sm:px-5">
              <h3 id="pulse-heading" className="text-[17px] font-bold text-on-surface">Sistem Durumu</h3>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-on-surface-variant">
                Anlık özet
              </span>
            </div>
            <dl className="grid grid-cols-3 divide-x divide-line px-2 py-5">
              <div className="px-3"><dt className="text-[11px] leading-4 text-on-surface-variant">Aktif oturum</dt><dd className="mt-2 font-display text-[28px] leading-none font-semibold tabular-nums text-on-surface">{stats.activeSessionCount}</dd></div>
              <div className="px-3"><dt className="text-[11px] leading-4 text-on-surface-variant">Son 24 saat</dt><dd className="mt-2 font-display text-[28px] leading-none font-semibold tabular-nums text-on-surface">{stats.recentAttendanceCount}</dd></div>
              <div className="px-3"><dt className="text-[11px] leading-4 text-on-surface-variant">Eşleşme</dt><dd className="mt-2 font-display text-[28px] leading-none font-semibold tabular-nums text-on-surface">%{linkedRate}</dd></div>
            </dl>
          </section>

          <section className="rounded-[20px] border border-line bg-surface-container-lowest" aria-labelledby="activity-heading">
            <div className="border-b border-line px-4 py-4 sm:px-5"><h3 id="activity-heading" className="text-[17px] font-bold text-on-surface">Son etkinlikler</h3></div>
            {recentActivity.length === 0 ? <p className="px-4 py-8 text-center text-sm text-on-surface-variant sm:px-5">Henüz yönetim hareketi kaydedilmedi.</p> : (
              <ol className="divide-y divide-line-soft">
                {recentActivity.slice(0, 5).map((activity) => <li key={activity.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-surface-container text-on-surface-variant"><MaterialIcon name="history" className="text-base" /></span>
                  <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium text-on-surface">{actionLabels[activity.action] ?? activity.action.replaceAll("_", " ")}</p><p className="mt-0.5 truncate text-[11px] text-on-surface-variant">{activity.actor?.name?.trim() || activity.actor?.email || "Sistem"}</p></div>
                  <time className="shrink-0 text-[11px] tabular-nums text-on-surface-variant" dateTime={new Date(activity.createdAt).toISOString()}>{formatTurkeyDateTime(activity.createdAt)}</time>
                </li>)}
              </ol>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}
