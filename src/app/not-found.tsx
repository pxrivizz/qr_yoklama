import Link from "next/link";

import { BrandMark } from "@/components/brand/brand-mark";
import { MaterialIcon } from "@/components/ui/icons";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-6 py-16">
      <section className="animate-fade-in-up w-full max-w-lg text-center">
        <Link
          href="/"
          className="mx-auto inline-flex items-center gap-2.5 text-sm font-semibold text-on-surface"
        >
          <BrandMark className="size-9" priority />
          DersDevam
        </Link>

        <p className="mt-10 tabular-nums text-sm font-semibold tracking-[0.2em] text-on-surface-variant">
          404
        </p>
        <h1 className="mt-3 text-3xl font-display font-semibold tracking-[-0.02em] text-on-surface sm:text-4xl">
          Bu sayfa bulunamadı
        </h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-on-surface-variant">
          Bağlantı değişmiş, kaldırılmış veya hatalı yazılmış olabilir. Ana sayfaya dönerek güvenli şekilde devam edebilirsiniz.
        </p>

        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-ink"
          >
            <MaterialIcon name="home" className="text-lg" />
            Ana sayfaya dön
          </Link>
          <Link
            href="/giris"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-white px-5 py-2.5 text-sm font-medium text-on-surface transition-colors hover:bg-surface-container-low"
          >
            Giriş sayfasına git
          </Link>
        </div>
      </section>
    </main>
  );
}
