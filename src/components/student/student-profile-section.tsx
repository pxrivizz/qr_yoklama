"use client";

import { useState } from "react";

import { StudentNumberForm } from "@/components/student/student-number-form";
import { StudentPhotoUpload } from "@/components/student/student-photo-upload";
import { Button } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";
import { StatusMessage } from "@/components/ui/status-message";

type StudentProfileSectionProps = {
  student: {
    name: string | null;
    email: string;
    schoolNumber: string | null;
    image: string | null;
  };
};

export function StudentProfileSection({ student }: StudentProfileSectionProps) {
  const [isEditingNumber, setIsEditingNumber] = useState(false);
  const isNumberVerified = Boolean(student.schoolNumber);

  return (
    <section
      aria-labelledby="student-profile-heading"
      className="overflow-hidden rounded-[20px] border border-line bg-surface-container-lowest"
    >
      <header className="flex flex-col gap-3 border-b border-line-soft px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-5">
        <div className="flex min-w-0 items-start gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-container text-on-surface">
            <MaterialIcon name="badge" className="text-xl" />
          </div>
          <div className="min-w-0">
            <h2 id="student-profile-heading" className="text-[17px] font-bold text-on-surface">
              Öğrenci Profili
            </h2>
            <p className="mt-0.5 text-sm font-medium text-on-surface [overflow-wrap:anywhere]">
              {student.name ?? "Öğrenci"}
            </p>
            <p className="text-sm text-on-surface-variant [overflow-wrap:anywhere]">
              {student.email}
            </p>
          </div>
        </div>

        <p className="max-w-xs text-sm leading-5 text-on-surface-variant sm:text-right">
          Yoklamaya katılabilmek için fotoğrafınızı ve öğrenci numaranızı güncel tutun.
        </p>
      </header>

      <div className="grid md:grid-cols-[1.15fr_0.85fr]">
        <div className="px-4 py-4 sm:px-5 sm:py-5">
          <StudentPhotoUpload currentImage={student.image} />
        </div>

        <div className="border-t border-line-soft px-4 py-4 sm:px-5 sm:py-5 md:border-l md:border-t-0">
          {isNumberVerified ? (
            <div className="grid h-full content-start gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-success">
                    <MaterialIcon name="verified" filled className="text-lg" />
                    <p className="text-sm font-semibold">Doğrulanmış numara</p>
                  </div>
                  <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-on-surface">
                    {student.schoolNumber}
                  </p>
                  <p className="mt-1 text-sm leading-5 text-on-surface-variant">
                    Ders kayıtlarınız bu numarayla eşleştiriliyor.
                  </p>
                </div>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setIsEditingNumber(!isEditingNumber)}
                  aria-expanded={isEditingNumber}
                  className="min-h-11 gap-1.5"
                >
                  <MaterialIcon name={isEditingNumber ? "close" : "edit"} className="text-base" />
                  {isEditingNumber ? "Formu Kapat" : "Numarayı Güncelle"}
                </Button>
              </div>

              {isEditingNumber && (
                <div className="border-t border-line-soft pt-4">
                  <p className="mb-3 text-sm leading-5 text-on-surface-variant">
                    Numaranızı güncellediğinizde kayıtlı dersleriniz yeniden eşleştirilecektir:
                  </p>
                  <StudentNumberForm
                    defaultValue={student.schoolNumber}
                    onSuccess={() => setIsEditingNumber(false)}
                    onCancel={() => setIsEditingNumber(false)}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-4">
              <StatusMessage variant="warning" title="Öğrenci numarası doğrulanmadı">
                Derslerinizle eşleşmek ve yoklamaya katılmak için okul numaranızı doğrulayın.
              </StatusMessage>

              <StudentNumberForm defaultValue={student.schoolNumber} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
