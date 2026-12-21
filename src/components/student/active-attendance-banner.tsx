"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { StudentQrModal } from "./student-qr-modal";
import { MaterialIcon } from "@/components/ui/icons";
import type { StudentActiveSessionItem } from "@/lib/attendance/session-service";
import { formatPreparatorySlot } from "@/lib/attendance/slot";

type ActiveAttendanceBannerProps = {
  initialSessions?: StudentActiveSessionItem[];
};

export function ActiveAttendanceBanner({ initialSessions = [] }: ActiveAttendanceBannerProps) {
  const router = useRouter();
  const [sessions, setSessions] = useState<StudentActiveSessionItem[]>(initialSessions);
  const [selectedSession, setSelectedSession] = useState<StudentActiveSessionItem | null>(null);

  async function refreshActiveSessions() {
    try {
      const res = await fetch("/api/student/active-sessions");
      if (res.ok) {
        const json = await res.json();
        if (json.data) {
          setSessions(json.data);
        }
      }
    } catch {
      // Ignore polling errors
    }
  }

  useEffect(() => {
    const timer = setInterval(() => {
      void refreshActiveSessions();
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  const pendingSessions = sessions.filter((s) => !s.alreadyAttended);

  if (pendingSessions.length === 0) {
    return null;
  }

  return (
    <>
      <div className="space-y-3" aria-live="polite">
        {pendingSessions.map((session) => (
          <section
            key={session.sessionId}
            aria-label={`${session.courseName} için açık yoklama`}
            className="flex flex-col gap-3.5 rounded-[20px] border border-success-line bg-surface-container-lowest p-5 text-on-surface sm:p-6"
          >
            <p className="flex w-fit items-center gap-2 rounded-full bg-success-container px-3 py-1 text-xs font-bold uppercase tracking-wide text-success">
              <MaterialIcon name="sensors" className="text-base" />
              Yoklama şu anda açık
            </p>
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <h2 className="font-display text-xl font-semibold leading-snug text-on-surface">{session.courseName}</h2>
              <p className="mt-1 text-sm text-on-surface-variant">
                {session.courseCode} <span aria-hidden="true">·</span>{" "}
                {session.slotType === "CALENDAR_PERIOD" && session.sessionDate && session.lessonPeriod
                  ? formatPreparatorySlot(session.sessionDate, session.lessonPeriod)
                  : `Hafta ${session.weekNumber}, ${session.sessionIndexInWeek}. oturum`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedSession(session)}
              className="inline-flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-[14px] bg-accent px-5 text-base font-bold text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <MaterialIcon name="qr_code_scanner" className="text-[22px]" />
              QR Kodunu Tara
            </button>
          </section>
        ))}
      </div>

      {selectedSession && (
        <StudentQrModal
          open={Boolean(selectedSession)}
          onClose={() => {
            setSelectedSession(null);
            void refreshActiveSessions();
            router.refresh();
          }}
          targetCourseId={selectedSession.courseId}
          targetCourseName={selectedSession.courseName}
          targetCourseCode={selectedSession.courseCode}
        />
      )}
    </>
  );
}
