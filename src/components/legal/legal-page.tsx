import type { ReactNode } from "react";
import Link from "next/link";

import { BrandMark } from "@/components/brand/brand-mark";
import { LegalLinks } from "@/components/legal/legal-links";
import { MaterialIcon } from "@/components/ui/icons";
import { LEGAL_DOCUMENT_DATE_LABEL } from "@/lib/legal/documents";

type LegalSection = {
  id: string;
  title: string;
  content: ReactNode;
};

export function LegalPage({
  title,
  summary,
  sections,
  notice,
  showDraftNotice = true,
}: {
  title: string;
  summary: string;
  sections: LegalSection[];
  notice?: string;
  showDraftNotice?: boolean;
}) {
  return (
    <main className="min-h-dvh bg-surface-container-low text-on-surface">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5 font-semibold">
            <BrandMark className="size-8" priority />
            DersDevam
          </Link>
          <Link href="/giris" className="legal-page__portal-link inline-flex min-h-10 items-center gap-2 text-sm font-medium text-on-surface-variant hover:text-on-surface">
            Giriş portalı
            <MaterialIcon name="arrow_forward" className="text-[18px]" />
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-6 sm:px-6 sm:py-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12 lg:px-8">
        <aside className="legal-page__nav lg:sticky lg:top-8 lg:self-start">
          <p className="text-xs font-medium text-on-surface-variant">Son güncelleme: {LEGAL_DOCUMENT_DATE_LABEL}</p>
          <nav className="mt-5 hidden border-t border-line pt-5 lg:grid" aria-label={`${title} bölümleri`}>
            {sections.map((section) => (
              <a key={section.id} href={`#${section.id}`} className="py-2 text-sm text-on-surface-variant transition-colors hover:text-on-surface">
                {section.title}
              </a>
            ))}
          </nav>
        </aside>

        <article className="min-w-0">
          <div className="legal-page__intro max-w-3xl border-b border-line pb-8">
            <h1 className="font-display text-3xl font-semibold tracking-[-0.02em] sm:text-4xl">{title}</h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-on-surface-variant">{summary}</p>
            {notice ? (
              <div className="mt-6 flex items-start gap-3 rounded-2xl border border-line bg-surface-container-low p-4 text-sm leading-6 text-on-surface">
                <MaterialIcon name="verified_user" className="mt-0.5 shrink-0 text-[20px]" />
                <p>{notice}</p>
              </div>
            ) : showDraftNotice ? (
              <div className="mt-6 flex items-start gap-3 rounded-xl bg-warning-container p-4 text-sm leading-6 text-on-warning-container">
                <MaterialIcon name="gavel" className="mt-0.5 shrink-0 text-[20px]" />
                <p>
                  Bu metin, sistemin mevcut teknik işleyişine göre hazırlanmış bir taslaktır. Veri sorumlusunun resmî unvanı, hukuki sebepler, saklama süreleri ve başvuru kanalı kurumun hukuk/KVKK birimi tarafından yayın öncesinde doğrulanmalıdır.
                </p>
              </div>
            ) : null}
          </div>

          <div className="max-w-3xl divide-y divide-line">
            {sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-8 py-9 first:pt-10">
                <h2 className="text-xl font-semibold tracking-[-0.02em]">{section.title}</h2>
                <div className="legal-copy mt-4 text-sm leading-7 text-on-surface-variant">{section.content}</div>
              </section>
            ))}
          </div>
        </article>
      </div>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6 text-xs text-on-surface-variant sm:px-6 lg:px-8">
          <LegalLinks className="flex flex-wrap gap-x-5 gap-y-2" />
          <span>DersDevam · Ders Yoklama Sistemi</span>
        </div>
      </footer>
    </main>
  );
}
