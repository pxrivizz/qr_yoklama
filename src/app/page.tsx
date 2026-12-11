import Link from "next/link";

import { BrandMark } from "@/components/brand/brand-mark";
import { ButtonLink } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";
import { LegalLinks } from "@/components/legal/legal-links";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ hata?: string | string[] }>;
}) {
  const { hata } = await searchParams;
  const errorCode = Array.isArray(hata) ? hata[0] : hata;

  if (errorCode === "oturum" || errorCode === "yetki") {
    const isMissingSession = errorCode === "oturum";

    return (
      <main className="grid min-h-dvh place-items-center bg-background px-6 py-16">
        <section className="animate-fade-in-up w-full max-w-lg text-center">
          <Link
            href="/"
            className="mx-auto inline-flex items-center gap-2.5 text-sm font-semibold text-neutral-900"
          >
            <BrandMark className="size-9" priority />
            DersDevam
          </Link>

          <span className="mx-auto mt-10 grid size-14 place-items-center rounded-2xl bg-red-50 text-red-700 ring-1 ring-inset ring-red-200/80">
            <MaterialIcon
              name={isMissingSession ? "lock" : "shield_lock"}
              className="text-3xl"
            />
          </span>
          <p className="mt-5 font-mono text-xs font-semibold tracking-[0.18em] text-red-600">
            ERİŞİM UYARISI
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
            {isMissingSession ? "Oturumunuz yok" : "Bu sayfaya erişemezsiniz"}
          </h1>
          <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-neutral-600">
            {isMissingSession
              ? "Bu sayfayı açmak için hesabınızla giriş yapmanız gerekiyor."
              : "Hesabınızın rolü bu sayfa için uygun değil. Kendi panelinizden devam edebilirsiniz."}
          </p>

          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              href={isMissingSession ? "/giris" : "/panel"}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
            >
              <MaterialIcon
                name={isMissingSession ? "login" : "dashboard"}
                className="text-lg"
              />
              {isMissingSession ? "Giriş yap" : "Panelime dön"}
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-white px-5 py-2.5 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50"
            >
              <MaterialIcon name="home" className="text-lg" />
              Ana sayfaya dön
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-neutral-200/80 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <span className="flex items-center gap-2.5 text-base font-semibold text-neutral-900">
            <BrandMark className="size-8" priority />
            DersDevam
          </span>
          <Link
            href="/giris"
            className="rounded-lg border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-50 shadow-none"
          >
            Giriş yap
          </Link>
        </div>
      </header>

      <div className="relative overflow-hidden">
        <div className="animate-fade-in-up mx-auto flex max-w-5xl flex-1 flex-col justify-center px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
          <div>
            <span className="font-mono text-xs text-neutral-500">
              Muğla Sıtkı Koçman Üniversitesi
            </span>
          </div>

          <h1 className="mt-4 max-w-2xl text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl lg:text-5xl">
            QR Kodlu Ders Yoklama Sistemi
          </h1>

          <p className="mt-4 max-w-lg text-base leading-relaxed text-neutral-600">
            Derslerde QR kod okutarak öğrenci katılımını hızlı ve güvenli şekilde kaydetmeyi sağlayan yoklama sistemi.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/giris" size="lg">
              Giriş yap
            </ButtonLink>
          </div>
        </div>
      </div>

      <div className="border-t border-neutral-200/80 bg-neutral-50/50">
        <ol className="mx-auto grid max-w-5xl gap-6 px-4 py-16 sm:grid-cols-3 sm:px-6 sm:py-20 lg:px-8">
          {[
            ["school", "Dersi başlat", "Öğretim elemanı ders oturumunu açar ve yoklama QR kodunu yansıtır."],
            ["qr_code_scanner", "QR okut", "Öğrenci telefon kamerasıyla kodu taratarak derse katılır."],
            ["monitoring", "Anlık takip", "Katılan öğrenciler anlık olarak listelenir ve ders yoklaması tamamlanır."],
          ].map(([icon, title, text], index) => (
            <li
              key={title}
              className="rounded-xl border border-neutral-200/80 bg-white p-4 transition-colors hover:border-neutral-300 sm:p-5"
            >
              <div className="flex items-center justify-between">
                <span className="grid size-9 place-items-center rounded-lg bg-neutral-100 text-neutral-900">
                  <MaterialIcon name={icon} className="text-lg" />
                </span>
                <span className="font-mono text-xs text-neutral-400">
                  {String(index + 1).padStart(2, "0")}
                </span>
              </div>
              <h2 className="mt-4 text-base font-semibold text-neutral-900">{title}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">{text}</p>
            </li>
          ))}
        </ol>
      </div>

      <footer className="border-t border-neutral-200/80 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <span className="text-xs text-neutral-500">
            DersDevam · Ders Yoklama Sistemi
          </span>
          <div className="flex flex-col gap-2 sm:items-end">
            <span className="flex items-center gap-1.5 text-xs text-neutral-600">
              <MaterialIcon name="school" className="text-base" /> Muğla Sıtkı Koçman Üniversitesi
            </span>
            <LegalLinks className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-neutral-400" />
          </div>
        </div>
      </footer>
    </main>
  );
}
