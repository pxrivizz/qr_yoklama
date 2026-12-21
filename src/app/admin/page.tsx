import { redirect } from "next/navigation";

import { AdminAccountManager } from "@/components/admin/admin-account-manager";
import { AdminOverview } from "@/components/admin/admin-overview";
import { PageContainer } from "@/components/layout/page-container";
import { TeacherManager } from "@/components/admin/teacher-manager";
import { BugReportsView } from "@/components/teacher/bug-reports-view";
import { getAdminDashboardOverview, listAdmins, listTeachers } from "@/lib/admin/service";
import { requireAdmin } from "@/lib/auth/authorization";
import { listBugReports } from "@/lib/bug-reports/service";

export default async function AdminPage() {
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
    redirect("/giris");
  }
  const [teachers, admins, bugReportData, overview] = await Promise.all([
    listTeachers(),
    listAdmins(),
    listBugReports({ page: 1, pageSize: 20 }),
    getAdminDashboardOverview(),
  ]);

  const unresolvedReportCount =
    bugReportData.summary.PENDING + bugReportData.summary.IN_PROGRESS;

  return (
    <PageContainer width="wide" className="space-y-12">
        <AdminOverview
          stats={overview}
          unresolvedReportCount={unresolvedReportCount}
          recentActivity={overview.recentActivity}
          recentReports={bugReportData.reports.slice(0, 4)}
        />

        <section id="destek" className="scroll-mt-24 border-t border-line pt-10">
          <BugReportsView
            initialReports={bugReportData.reports}
            initialTotal={bugReportData.pagination.total}
            initialSummary={bugReportData.summary}
          />
        </section>

        {/* Akademik dönem yönetimi şimdilik gizli; veriler ve /api/admin/academic-periods yerinde duruyor. */}

        <section id="ogretmenler" className="scroll-mt-24 border-t border-line pt-10">
          <div className="mb-7 max-w-2xl">
            <h2 className="font-h2 text-h2 text-on-surface">Öğretmen yönetimi</h2>
            <p className="mt-2 text-on-surface-variant">Öğretmen hesaplarını oluşturun, erişimlerini yenileyin veya destek için hesaplarını görüntüleyin.</p>
          </div>
          <TeacherManager initialTeachers={teachers} />
        </section>

        <section id="yoneticiler" className="scroll-mt-24 border-t border-line pt-10">
          <div className="mb-7 max-w-2xl">
            <h2 className="font-h2 text-h2 text-on-surface">Yönetici erişimi</h2>
            <p className="mt-2 text-on-surface-variant">Kullanıcılara yönetici rolü verin ve tam yetkili hesapları tek noktadan yönetin.</p>
          </div>
          <AdminAccountManager currentAdminId={admin.id} initialAdmins={admins} />
        </section>
    </PageContainer>
  );
}
