import { PageContainer } from "@/components/layout/page-container";

export default function StudentLoading() {
  return (
    <PageContainer width="compact" aria-label="Sayfa yükleniyor" aria-busy="true">
      <div className="animate-pulse space-y-6">
        <div className="space-y-3">
          <div className="h-8 w-64 max-w-full rounded-lg bg-surface-container-high" />
          <div className="h-4 w-96 max-w-full rounded bg-surface-container" />
        </div>
        <div className="h-36 rounded-xl border border-outline-variant bg-surface-container-lowest" />
        <div className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
          <div className="h-5 w-40 rounded bg-surface-container-high" />
          <div className="h-14 rounded-lg bg-surface-container-low" />
          <div className="h-14 rounded-lg bg-surface-container-low" />
        </div>
      </div>
      <span className="sr-only">İçerik hazırlanıyor</span>
    </PageContainer>
  );
}
