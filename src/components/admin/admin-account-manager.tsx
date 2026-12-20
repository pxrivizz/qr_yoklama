"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";
import { StatusMessage } from "@/components/ui/status-message";

type AdminAccount = {
  id: string;
  name: string | null;
  email: string;
  createdAt: Date | string;
  hasPassword: boolean;
};

type ApiBody = { error?: { message?: string }; data?: AdminAccount[] };

export function AdminAccountManager({
  currentAdminId,
  initialAdmins,
}: {
  currentAdminId: string;
  initialAdmins: AdminAccount[];
}) {
  const router = useRouter();
  const [admins, setAdmins] = useState(initialAdmins);
  const [pending, setPending] = useState(false);
  const [removingId, setRemovingId] = useState<string>();
  const [confirmationEmail, setConfirmationEmail] = useState("");
  const [error, setError] = useState<string>();
  const [success, setSuccess] = useState<string>();

  async function createAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    setSuccess(undefined);
    setPending(true);

    const form = event.currentTarget;
    const formData = new FormData(form);

    try {
      const response = await fetch("/api/admin/accounts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: formData.get("name"),
          email: formData.get("email"),
          temporaryPassword: formData.get("temporaryPassword"),
        }),
      });
      const body = (await response.json()) as ApiBody;
      if (!response.ok) throw new Error(body.error?.message ?? "Yönetici hesabı oluşturulamadı.");

      form.reset();
      setSuccess("Yönetici yetkisi kaydedildi.");

      const refreshed = await fetch("/api/admin/accounts").then((result) => result.json()) as ApiBody;
      if (refreshed.data) setAdmins(refreshed.data);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Yönetici hesabı oluşturulamadı.");
    } finally {
      setPending(false);
    }
  }

  async function removeAccess(admin: AdminAccount) {
    setError(undefined);
    setSuccess(undefined);
    setPending(true);
    try {
      const response = await fetch(`/api/admin/accounts/${admin.id}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmationEmail }),
      });
      const body = (await response.json()) as ApiBody;
      if (!response.ok) throw new Error(body.error?.message ?? "Yönetici yetkisi kaldırılamadı.");

      const refreshed = await fetch("/api/admin/accounts").then((result) => result.json()) as ApiBody;
      if (refreshed.data) setAdmins(refreshed.data);
      setRemovingId(undefined);
      setConfirmationEmail("");
      setSuccess(`${admin.email} için yönetici erişimi kaldırıldı.`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Yönetici yetkisi kaldırılamadı.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(20rem,0.82fr)_minmax(0,1.18fr)] xl:items-start">
      <section className="overflow-hidden rounded-[20px] border border-line bg-surface-container-lowest" aria-labelledby="new-admin-heading">
        <div className="border-b border-line-soft px-4 py-4 sm:px-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-container text-on-surface-variant">
              <MaterialIcon name="shield_person" className="text-xl" />
            </span>
            <div>
              <h3 id="new-admin-heading" className="text-[17px] font-bold text-on-surface">Yönetici yetkisi ver</h3>
              <p className="mt-1 text-xs leading-5 text-on-surface-variant">Mevcut kullanıcıya ek rol verin veya yeni bir yönetici hesabı oluşturun.</p>
            </div>
          </div>
        </div>

        <form onSubmit={createAccount} className="space-y-4 p-4 sm:p-5">
          <label className="block text-sm font-medium text-on-surface">
            Ad soyad
            <input name="name" required maxLength={120} autoComplete="name" className="mt-1.5 min-h-11 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-3 outline-none focus:border-ink focus:ring-4 focus:ring-ink/10" />
          </label>
          <label className="block text-sm font-medium text-on-surface">
            E-posta
            <input name="email" type="email" required autoComplete="email" className="mt-1.5 min-h-11 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-3 outline-none focus:border-ink focus:ring-4 focus:ring-ink/10" />
          </label>
          <label className="block text-sm font-medium text-on-surface">
            Geçici şifre <span className="font-normal text-on-surface-variant">(yalnız yeni/parolasız hesap için)</span>
            <input name="temporaryPassword" type="password" minLength={10} autoComplete="new-password" className="mt-1.5 min-h-11 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-3 outline-none focus:border-ink focus:ring-4 focus:ring-ink/10" />
            <span className="mt-1 block text-xs font-normal leading-5 text-on-surface-variant">Mevcut kullanıcının parolası değiştirilmez.</span>
          </label>

          {(error || success) && (
            <div className="space-y-2">
              {error && <StatusMessage variant="error">{error}</StatusMessage>}
              {success && <StatusMessage variant="success">{success}</StatusMessage>}
            </div>
          )}

          <Button type="submit" className="w-full gap-2" disabled={pending}>
            <MaterialIcon name="admin_panel_settings" className="text-lg" />
            {pending ? "Kaydediliyor…" : "Yönetici Yetkisini Kaydet"}
          </Button>
        </form>
      </section>

      <section className="min-w-0 overflow-hidden rounded-[20px] border border-line bg-surface-container-lowest" aria-labelledby="admin-list-heading">
        <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-4 sm:px-5">
          <div>
            <h3 id="admin-list-heading" className="text-[17px] font-bold text-on-surface">Yönetici hesapları</h3>
            <p className="mt-1 text-xs text-on-surface-variant">Sisteme tam yönetim yetkisiyle erişebilen hesaplar</p>
          </div>
          <Badge variant="code">{admins.length}</Badge>
        </div>

        <div className="divide-y divide-line">
          {admins.map((admin) => {
            const isCurrent = admin.id === currentAdminId;
            return (
              <div key={admin.id}>
                <article className="flex items-center gap-4 px-4 py-4 sm:px-5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-container text-on-surface-variant">
                    <MaterialIcon name="admin_panel_settings" className="text-xl" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="truncate text-sm font-semibold text-on-surface">{admin.name?.trim() || "İsimsiz yönetici"}</h4>
                      {isCurrent && <Badge variant="success">Bu hesap</Badge>}
                      {!admin.hasPassword && <Badge variant="warning">Şifre bekliyor</Badge>}
                    </div>
                    <p className="mt-1 truncate text-xs text-on-surface-variant">{admin.email}</p>
                  </div>
                  {isCurrent ? (
                    <span className="hidden items-center gap-1.5 text-xs font-medium text-on-surface-variant sm:inline-flex">
                      <MaterialIcon name="verified_user" className="text-base text-on-surface" />
                      Tam yetki
                    </span>
                  ) : (
                    <Button
                      type="button"
                      variant="danger"
                      onClick={() => {
                        setRemovingId(removingId === admin.id ? undefined : admin.id);
                        setConfirmationEmail("");
                      }}
                    >
                      Yetkiyi kaldır
                    </Button>
                  )}
                </article>
                {removingId === admin.id && (
                  <div className="border-t border-error/30 bg-error-container/70 px-4 py-4 sm:px-5">
                    <p className="text-xs leading-5 text-on-error-container">
                      Onaylamak için <strong>{admin.email}</strong> adresini yazın. Başka rolleri varsa yalnız admin rolü kaldırılır.
                    </p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="email"
                        value={confirmationEmail}
                        onChange={(event) => setConfirmationEmail(event.target.value)}
                        className="min-h-10 flex-1 rounded-lg border border-error/30 bg-white px-3 text-sm outline-none focus:border-error"
                        aria-label={`${admin.email} yönetici kaldırma onayı`}
                      />
                      <Button
                        type="button"
                        className="bg-error hover:bg-error"
                        disabled={pending || confirmationEmail.trim().toLowerCase() !== admin.email.toLowerCase()}
                        onClick={() => removeAccess(admin)}
                      >
                        {pending ? "Kaldırılıyor…" : "Erişimi kaldır"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="border-t border-line bg-surface-container-low px-4 py-4 text-xs leading-5 text-on-surface-variant sm:px-5">
          Yönetici hesabı oluşturma işlemleri güvenlik günlüğüne kaydedilir. Her yönetici kendi hesabıyla giriş yapmalıdır.
        </div>
      </section>
    </div>
  );
}
