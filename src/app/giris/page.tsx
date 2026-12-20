import Link from "next/link";
import type { Metadata } from "next";

import { auth, signOut } from "@/auth";
import { BrandMark } from "@/components/brand/brand-mark";
import { LoginPortalForm } from "@/components/auth/login-portal-form";
import { MaterialIcon } from "@/components/ui/icons";
import { StatusMessage } from "@/components/ui/status-message";
import { LegalLinks } from "@/components/legal/legal-links";

export const metadata: Metadata = {
  title: "Giriş",
  description: "DersDevam öğrenci, öğretim elemanı ve yönetici giriş portalı.",
  alternates: { canonical: "/giris" },
};

function getErrorMessage(error?: string | string[]): string | null {
  const errorKey = typeof error === "string" ? error : Array.isArray(error) ? error[0] : null;
  if (!errorKey) return null;
  switch (errorKey) {
    case "Configuration":
      return "Google OAuth yapılandırması tamamlanamadı. Lütfen sistem yöneticisine başvurun.";
    case "AccessDenied":
      return "Giriş reddedildi. Lütfen bilgilerinizi kontrol edin.";
    default:
      return "Giriş yapılırken bir hata oluştu. Lütfen bilgilerinizi kontrol edin.";
  }
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; oturum?: string | string[] }>;
}) {
  const session = await auth();
  const { error, oturum } = await searchParams;
  const errorMessage = getErrorMessage(error);
  const sessionMessage = oturum === "zaman-asimi"
    ? "Güvenliğiniz için 20 dakika işlem yapılmayan oturumunuz kapatıldı."
    : null;

  return (
    <main className="flex min-h-dvh flex-col justify-between bg-surface-container-low/60 p-4 sm:p-6 lg:p-8">
      <header className="mx-auto flex w-full max-w-md items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-on-surface-variant transition-colors hover:text-on-surface"
        >
          <MaterialIcon name="arrow_back" className="text-base" />
          Ana sayfa
        </Link>
        <Link
          href="/"
          className="flex items-center gap-2.5 text-xs font-semibold text-on-surface transition-opacity hover:opacity-80"
        >
          <BrandMark className="size-7" priority />
          DersDevam
        </Link>
      </header>

      <div className="mx-auto my-auto w-full max-w-md py-6">
        <div className="animate-fade-in-up rounded-[20px] border border-line bg-surface-container-lowest p-4 sm:p-5">
          <div className="text-center mb-6">
            <BrandMark className="mx-auto size-12" priority />
            <h1 className="mt-4 text-2xl font-display font-semibold tracking-[-0.02em] text-on-surface">
              Giriş Portalı
            </h1>
            <p className="mt-1 text-xs text-on-surface-variant">
              Devam etmek için rolünüzü seçin
            </p>
          </div>

          {errorMessage && (
            <div className="mb-5">
              <StatusMessage variant="error" size="compact">
                {errorMessage}
              </StatusMessage>
            </div>
          )}

          {sessionMessage && !session?.user && (
            <div className="mb-5">
              <StatusMessage size="compact">{sessionMessage}</StatusMessage>
            </div>
          )}

          {session?.user ? (
            <div className="rounded-xl border border-line bg-surface-container-low/70 p-4">
              <div className="flex items-center gap-3">
                <div className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-container-high font-semibold text-xs text-on-surface">
                  {(session.user.name ?? session.user.email ?? "U").charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-on-surface">
                    {session.user.name ?? session.user.email}
                  </p>
                  <p className="truncate text-xs text-on-surface-variant">{session.user.email}</p>
                </div>
              </div>
              <p className="mt-3 text-xs text-on-surface-variant">
                Bu hesapla oturumunuz açık bulunuyor ({session.user.role === "ADMIN" ? "Yönetici" : session.user.role === "TEACHER" ? "Öğretim Elemanı" : "Öğrenci"}).
              </p>
              <div className="mt-4 flex flex-col gap-2">
                <Link
                  href="/panel"
                  className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-ink shadow-none"
                >
                  Panele Devam Et
                </Link>
                <form
                  action={async () => {
                    "use server";
                    await signOut({ redirectTo: "/giris" });
                  }}
                >
                  <button
                    type="submit"
                    className="inline-flex min-h-9 w-full items-center justify-center rounded-lg border border-line bg-white px-3 py-2 text-xs font-medium text-on-surface-variant transition-colors hover:bg-surface-container-low hover:text-on-surface"
                  >
                    Farklı hesapla giriş yap
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <>
              <LoginPortalForm />
              <p className="mt-6 border-t border-line pt-5 text-center text-[11px] leading-5 text-on-surface-variant">
                Giriş işlemi sırasında hesap, güvenlik ve yoklama doğrulama verileri işlenir.
              </p>
            </>
          )}
        </div>
      </div>

      <footer className="mx-auto w-full max-w-md text-center">
        <p className="text-xs text-on-surface-variant">
          DersDevam · Ders Yoklama Sistemi
        </p>
        <LegalLinks className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[10px] text-on-surface-variant" />
      </footer>
    </main>
  );
}
