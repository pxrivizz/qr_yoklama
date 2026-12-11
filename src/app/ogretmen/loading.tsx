import { PageContainer } from "@/components/layout/page-container";

export default function TeacherLoading() {
  return (
    <PageContainer aria-label="Sayfa yükleniyor" aria-busy="true">
      <div className="animate-pulse space-y-6">
        <div className="space-y-3">
          <div className="h-3 w-32 rounded-full bg-surface-container-high" />
          <div className="h-8 w-64 max-w-full rounded-lg bg-surface-container-high" />
          <div className="h-4 w-96 max-w-full rounded bg-surface-container" />
        </div>
        <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest">
          <div className="h-14 border-b border-outline-variant bg-surface-container-low" />
          <div className="space-y-4 p-5">
            <div className="h-11 rounded-lg bg-surface-container" />
            <div className="h-11 rounded-lg bg-surface-container" />
            <div className="h-24 rounded-lg bg-surface-container-low" />
          </div>
        </div>
      </div>
      <span className="sr-only">İçerik hazırlanıyor</span>
    </PageContainer>
  );
}
