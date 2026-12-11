import { PageContainer } from "@/components/layout/page-container";

export default function AdminLoading() {
  return (
    <PageContainer width="wide" aria-label="Sayfa yükleniyor" aria-busy="true">
      <div className="animate-pulse space-y-8">
        <div className="space-y-3">
          <div className="h-8 w-72 max-w-full rounded-lg bg-surface-container-high" />
          <div className="h-4 w-[32rem] max-w-full rounded bg-surface-container" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="h-28 rounded-xl border border-outline-variant bg-surface-container-lowest" />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-outline-variant bg-surface-container-lowest" />
      </div>
      <span className="sr-only">İçerik hazırlanıyor</span>
    </PageContainer>
  );
}
