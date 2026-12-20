"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

export function YdoAbsenceEditor({
  courseId,
  enrollmentId,
  studentName,
  field,
  hours,
  canReset = false,
}: {
  courseId: string;
  enrollmentId: string;
  studentName: string;
  field: "carried" | "local";
  hours: number;
  canReset?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const label = field === "carried" ? "Devreden devamsızlık" : "Bu shuffle'daki devamsızlık";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const rawHours = String(form.get("hours") ?? "").trim();
    const reset = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "reset";
    const reason = String(form.get("reason") ?? "").trim();
    if (reason.length < 3 || (!reset && (!/^\d+$/.test(rawHours) || Number(rawHours) > 5_000))) {
      setError("Geçerli bir ders saati ve en az üç karakterlik gerekçe girin.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/courses/${courseId}/enrollments/${enrollmentId}/ydo-absence`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          [field === "carried" ? "carriedHours" : "localHours"]: reset ? null : Number(rawHours),
          reason,
        }),
      });
      const result = (await response.json()) as { error?: { message?: string } };
      if (!response.ok) throw new Error(result.error?.message ?? "Devamsızlık kaydedilemedi.");
      setOpen(false);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Devamsızlık kaydedilemedi.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="whitespace-nowrap"
        aria-label={`${studentName} · ${label} · ${hours} saat · Düzenle`}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        {hours} · Düzenle
      </Button>
      {open && (
        <Modal
          open
          onClose={() => {
            if (!pending) setOpen(false);
          }}
          title={label}
          description={studentName}
          className="max-w-md"
        >
          <form className="grid gap-4 text-left" onSubmit={save}>
            <Input
              id={`hours-${enrollmentId}-${field}`}
              label="Ders saati"
              name="hours"
              type="number"
              inputMode="numeric"
              min={0}
              max={5_000}
              defaultValue={hours}
              required
            />
            <Textarea
              id={`reason-${enrollmentId}-${field}`}
              label="Düzeltme gerekçesi"
              name="reason"
              rows={2}
              minLength={3}
              maxLength={500}
              required
            />
            {error && (
              <p role="alert" className="text-sm text-error">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {canReset && (
                <Button type="submit" value="reset" variant="secondary" disabled={pending}>
                  Hesaplanan değere dön
                </Button>
              )}
              <Button type="submit" disabled={pending}>
                {pending ? "Kaydediliyor…" : "Kaydet"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
