"use client";

import { useState, useTransition } from "react";
import { BrandMark } from "@/components/brand/brand-mark";
import { MaterialIcon } from "@/components/ui/icons";
import { StatusMessage } from "@/components/ui/status-message";
import { cn } from "@/lib/cn";
import { loginWithCredentialsAction, loginWithGoogleAction } from "@/app/giris/actions";
import { SignInSubmit } from "@/components/auth/sign-in-submit";

type PortalRole = "student" | "academic" | "admin";

export function LoginPortalForm() {
  const [selectedRole, setSelectedRole] = useState<PortalRole>("student");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleRoleChange = (role: PortalRole) => {
    setSelectedRole(role);
    setErrorMessage(null);
  };

  const handleCredentialsSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const formData = new FormData(event.currentTarget);
    formData.set("portalRole", selectedRole);

    startTransition(async () => {
      const res = await loginWithCredentialsAction(formData);
      if (res?.error) {
        setErrorMessage(res.error);
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* ── 3-Way Role Selector ── */}
      <fieldset>
        <legend className="sr-only">Giriş türünü seçin</legend>
        <div className="grid grid-cols-3 rounded-xl border border-line bg-surface-container p-1">
        <button
          type="button"
          onClick={() => handleRoleChange("student")}
          aria-pressed={selectedRole === "student"}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-[background-color,color,box-shadow] duration-150",
            selectedRole === "student"
              ? "bg-white text-on-surface shadow-sm"
              : "text-on-surface-variant hover:text-on-surface"
          )}
        >
          <MaterialIcon name="school" className="text-base text-on-surface-variant" />
          <span>Öğrenci</span>
        </button>

        <button
          type="button"
          onClick={() => handleRoleChange("academic")}
          aria-pressed={selectedRole === "academic"}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-[background-color,color,box-shadow] duration-150",
            selectedRole === "academic"
              ? "bg-white text-on-surface shadow-sm"
              : "text-on-surface-variant hover:text-on-surface"
          )}
        >
          <MaterialIcon name="badge" className="text-base text-on-surface-variant" />
          <span>Akademik</span>
        </button>

        <button
          type="button"
          onClick={() => handleRoleChange("admin")}
          aria-pressed={selectedRole === "admin"}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-[background-color,color,box-shadow] duration-150",
            selectedRole === "admin"
              ? "bg-white text-on-surface shadow-sm"
              : "text-on-surface-variant hover:text-on-surface"
          )}
        >
          <MaterialIcon name="admin_panel_settings" className="text-base text-on-surface-variant" />
          <span>Yönetici</span>
        </button>
        </div>
      </fieldset>

      {/* ── Error Banner ── */}
      {errorMessage && (
        <StatusMessage variant="error" size="compact">
          {errorMessage}
        </StatusMessage>
      )}

      {/* ── 1. ÖĞRENCİ GİRİŞİ (Sadece Google, Kurumsal Zorunluluk Yok) ── */}
      {selectedRole === "student" && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="text-center">
            <h2 className="text-base font-bold text-on-surface">Öğrenci girişi</h2>
            <p className="mt-1 text-xs text-on-surface-variant">
              Google hesabınızla giriş yapın
            </p>
          </div>

          <form action={loginWithGoogleAction} className="pt-2">
            <SignInSubmit />
          </form>
        </div>
      )}

      {/* ── 2. AKADEMİK PERSONEL GİRİŞİ (Sadece Mail + Şifre, Google Yok) ── */}
      {selectedRole === "academic" && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="text-center">
            <h2 className="text-base font-bold text-on-surface">Akademik personel girişi</h2>
            <p className="mt-1 text-xs text-on-surface-variant">
              E-posta ve şifrenizle giriş yapın
            </p>
          </div>

          <form onSubmit={handleCredentialsSubmit} className="space-y-3.5 pt-1">
            <div>
              <label htmlFor="academic-email" className="mb-1 block text-xs font-semibold text-on-surface">
                E-posta
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-on-surface-variant">
                  <MaterialIcon name="mail" className="text-base" />
                </span>
                <input
                  id="academic-email"
                  type="email"
                  name="email"
                  autoComplete="username"
                  required
                  placeholder="ad.soyad@mu.edu.tr"
                  className="w-full rounded-lg border border-outline py-2 pl-9 pr-3 text-base text-on-surface placeholder:text-on-surface-variant focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="academic-password" className="mb-1 block text-xs font-semibold text-on-surface">
                Şifre
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-on-surface-variant">
                  <MaterialIcon name="lock" className="text-base" />
                </span>
                <input
                  id="academic-password"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-outline py-2 pl-9 pr-3 text-base text-on-surface placeholder:text-on-surface-variant focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink sm:text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-ink disabled:opacity-50 shadow-sm"
            >
              {isPending && <MaterialIcon name="progress_activity" className="animate-spin text-base" />}
              {isPending ? "Giriş yapılıyor…" : "Giriş yap"}
            </button>
          </form>
        </div>
      )}

      {/* ── 3. ADMIN GİRİŞİ (Sadece Mail + Şifre, Google Yok) ── */}
      {selectedRole === "admin" && (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div className="text-center">
            <h2 className="text-base font-bold text-on-surface">Yönetici girişi</h2>
            <p className="mt-1 text-xs text-on-surface-variant">
              Yönetici e-posta ve şifrenizle giriş yapın
            </p>
          </div>

          <form onSubmit={handleCredentialsSubmit} className="space-y-3.5 pt-1">
            <div>
              <label htmlFor="admin-email" className="mb-1 block text-xs font-semibold text-on-surface">
                E-posta
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-on-surface-variant">
                  <MaterialIcon name="admin_panel_settings" className="text-base text-on-surface-variant" />
                </span>
                <input
                  id="admin-email"
                  type="email"
                  name="email"
                  autoComplete="username"
                  required
                  placeholder="admin@mu.edu.tr"
                  className="w-full rounded-lg border border-outline py-2 pl-9 pr-3 text-base text-on-surface placeholder:text-on-surface-variant focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="admin-password" className="mb-1 block text-xs font-semibold text-on-surface">
                Şifre
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-on-surface-variant">
                  <MaterialIcon name="key" className="text-base text-on-surface-variant" />
                </span>
                <input
                  id="admin-password"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-outline py-2 pl-9 pr-3 text-base text-on-surface placeholder:text-on-surface-variant focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink sm:text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-ink disabled:opacity-50 shadow-sm"
            >
              {isPending && <MaterialIcon name="progress_activity" className="animate-spin text-base" />}
              {isPending ? "Giriş yapılıyor…" : "Giriş yap"}
            </button>
          </form>
        </div>
      )}

      {/* ── Tam Ekran Geçiş Animasyonu (Akademik & Admin) ── */}
      {isPending && (
        <div
          className="signin-transition"
          role="status"
          aria-live="polite"
          aria-label="Giriş yapılıyor, panel hazırlanıyor"
        >
          <div className="signin-transition__glow" aria-hidden="true" />
          <div className="signin-transition__mark" aria-hidden="true">
            <span className="signin-transition__orbit" />
            <span className="signin-transition__logo">
              <BrandMark className="size-14" variant="sidebar" />
            </span>
          </div>
          <div className="relative text-center">
            <p className="text-sm font-semibold text-on-surface">Oturumunuz hazırlanıyor</p>
            <p className="mt-1 text-xs text-on-surface-variant">Size uygun panel açılıyor…</p>
          </div>
        </div>
      )}
    </div>
  );
}
