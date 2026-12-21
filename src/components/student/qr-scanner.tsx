"use client";

import { useRouter } from "next/navigation";

import { AttendanceScanFlow } from "@/components/student/attendance-scan-flow";

/** Telefon kamerasıyla okutulan yoklama bağlantısının açıldığı /tara sayfası. */
export function QrScanner({
  initialToken,
  targetCourseId,
}: {
  initialToken?: string;
  targetCourseId?: string;
}) {
  const router = useRouter();
  return (
    <main className="flex min-h-dvh flex-col bg-ink">
      <AttendanceScanFlow
        initialToken={initialToken}
        targetCourseId={targetCourseId}
        closeLabel="Çık"
        onClose={() => router.push("/")}
        onDone={() => router.push("/ogrenci")}
      />
    </main>
  );
}
