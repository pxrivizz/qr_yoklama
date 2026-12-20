import { PageContainer } from "@/components/layout/page-container";
import { BugReportsView } from "@/components/teacher/bug-reports-view";
import { QrLogsView } from "@/components/teacher/qr-logs-view";
import { getQrScanLogs } from "@/lib/attendance/qr-log-service";
import { requireAdmin } from "@/lib/auth/authorization";
import { listBugReports } from "@/lib/bug-reports/service";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminLogsPage() {
  await requireAdmin();

  const [courses, initialData, bugReportData] = await Promise.all([
    prisma.course.findMany({
      select: { id: true, name: true, code: true },
      orderBy: { code: "asc" },
    }),
    getQrScanLogs({ page: 1, pageSize: 20 }),
    listBugReports({ page: 1, pageSize: 20 }),
  ]);

  return (
    <PageContainer width="wide" className="space-y-8">
        <div className="border-b border-line pb-6">
          <p className="text-[13px] font-semibold text-on-surface-variant">Güvenlik ve denetim</p>
          <h1 className="mt-1 font-h1 text-h1 text-on-surface">Sistem Logları</h1>
          <p className="mt-1 text-sm text-on-surface-variant">
            Kullanıcı bildirimlerini yönetin ve tüm QR okutma denetim kayıtlarını inceleyin.
          </p>
        </div>

        <BugReportsView
          initialReports={bugReportData.reports}
          initialTotal={bugReportData.pagination.total}
          initialSummary={bugReportData.summary}
        />

        <div className="border-t border-line pt-8">
          <h2 className="text-[17px] font-bold text-on-surface">QR okutma kayıtları</h2>
          <p className="mt-1 text-sm text-on-surface-variant">
            Yoklama denemelerini, ağ ve konum kontrollerini ayrıntılı inceleyin.
          </p>
        </div>

        <QrLogsView
          initialLogs={initialData.logs}
          initialTotal={initialData.pagination.total}
          initialStats={initialData.stats}
          courses={courses}
        />
    </PageContainer>
  );
}
