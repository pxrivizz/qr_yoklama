"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusMessage } from "@/components/ui/status-message";

type AcademicPeriod = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  isActive: boolean;
  _count: { courses: number };
};

type AcademicPeriodManagerProps = {
  initialPeriods: AcademicPeriod[];
};

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("tr-TR", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value.includes("T") ? value : `${value}T00:00:00.000Z`));
}

export function AcademicPeriodManager({ initialPeriods }: AcademicPeriodManagerProps) {
  const [periods, setPeriods] = useState(initialPeriods);
  const [pending, setPending] = useState(false);
  const [activatingId, setActivatingId] = useState<string>();
  const [message, setMessage] = useState<{ variant: "success" | "error"; text: string }>();

  async function createPeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage(undefined);
    const form = event.currentTarget;
    const values = new FormData(form);

    try {
      const response = await fetch("/api/admin/academic-periods", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: String(values.get("name") ?? ""),
          startsOn: String(values.get("startsOn") ?? ""),
          endsOn: String(values.get("endsOn") ?? ""),
          isActive: values.get("isActive") === "on",
        }),
      });
      const body = await response.json() as { data?: AcademicPeriod; error?: { message?: string } };
      if (!response.ok || !body.data) throw new Error(body.error?.message ?? "Dönem eklenemedi.");

      setPeriods((current) => [
        body.data!,
        ...current.map((period) => body.data?.isActive ? { ...period, isActive: false } : period),
      ]);
      form.reset();
      setMessage({ variant: "success", text: "Akademik dönem eklendi." });
    } catch (error) {
      setMessage({ variant: "error", text: error instanceof Error ? error.message : "Dönem eklenemedi." });
    } finally {
      setPending(false);
    }
  }

  async function activate(periodId: string) {
    setActivatingId(periodId);
    setMessage(undefined);
    try {
      const response = await fetch(`/api/admin/academic-periods/${periodId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isActive: true }),
      });
      const body = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Dönem etkinleştirilemedi.");
      setPeriods((current) => current.map((period) => ({ ...period, isActive: period.id === periodId })));
      setMessage({ variant: "success", text: "Aktif dönem güncellendi." });
    } catch (error) {
      setMessage({ variant: "error", text: error instanceof Error ? error.message : "Dönem etkinleştirilemedi." });
    } finally {
      setActivatingId(undefined);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <form onSubmit={createPeriod} className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
        <h3 className="font-h3 text-h3 text-on-surface">Yeni dönem</h3>
        <div className="mt-4 grid gap-4">
          <Input name="name" label="Dönem adı" required placeholder="2026-2027 Bahar" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input name="startsOn" label="Başlangıç" type="date" required />
            <Input name="endsOn" label="Bitiş" type="date" required />
          </div>
          <label className="flex items-center gap-2 text-sm text-on-surface">
            <input name="isActive" type="checkbox" className="size-4 accent-primary" />
            Eklenince aktif dönem yap
          </label>
          <Button type="submit" disabled={pending}>{pending ? "Ekleniyor…" : "Dönem ekle"}</Button>
        </div>
      </form>

      <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest">
        <div className="border-b border-outline-variant px-5 py-4">
          <h3 className="font-h3 text-h3 text-on-surface">Tanımlı dönemler</h3>
        </div>
        {periods.length === 0 ? (
          <p className="p-5 text-sm text-on-surface-variant">Henüz dönem tanımlanmadı.</p>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {periods.map((period) => (
              <li key={period.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <p className="font-semibold text-on-surface">
                    {period.name}
                    {period.isActive && <span className="ml-2 text-xs font-medium text-secondary">Aktif</span>}
                  </p>
                  <p className="mt-1 text-xs text-on-surface-variant">
                    {dateLabel(period.startsOn)} – {dateLabel(period.endsOn)} · {period._count.courses} ders
                  </p>
                </div>
                {!period.isActive && (
                  <Button type="button" variant="secondary" size="sm" disabled={Boolean(activatingId)} onClick={() => void activate(period.id)}>
                    {activatingId === period.id ? "Etkinleştiriliyor…" : "Aktif yap"}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {message && <StatusMessage variant={message.variant} className="lg:col-span-2">{message.text}</StatusMessage>}
    </div>
  );
}
