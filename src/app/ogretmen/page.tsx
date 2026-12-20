import Link from "next/link";

import { PageContainer } from "@/components/layout/page-container";
import { DashboardAttendancePicker } from "@/components/teacher/dashboard-attendance-picker";
import { AcademicPeriodSelect } from "@/components/teacher/academic-period-select";
import { ButtonLink } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";
import { parseSessionDate, WEEKDAYS, weekdayForSessionDate } from "@/lib/attendance/slot";
import { requireTeacher } from "@/lib/auth/authorization";
import { getTeacherDashboardData } from "@/lib/dashboard/service";
import { istanbulTimeOfDay, pickCurrentCourseId } from "@/lib/attendance/current-course";
import { formatTurkeyDateTime } from "@/lib/date-time";
import { listAcademicPeriods } from "@/lib/academic-periods/service";

const dateFormatter = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

const weekdayFormatter = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  weekday: "long",
});

function DateTile({ date }: { date: string }) {
  const day = weekdayForSessionDate(date);
  const weekday = WEEKDAYS.find(({ weekday }) => weekday === day)?.shortLabel ??
    (day === 6 ? "Cmt" : "Paz");

  return (
    <time
      dateTime={date}
      aria-label={dateFormatter.format(parseSessionDate(date))}
      className="grid size-14 shrink-0 content-center justify-items-center gap-0.5 rounded-xl bg-surface-container"
    >
      <span className="text-xl leading-none font-bold tabular-nums text-on-surface">{Number(date.slice(-2))}</span>
      <span className="text-[11px] leading-none font-semibold uppercase text-on-surface-variant">{weekday}</span>
    </time>
  );
}

export default async function TeacherDashboard({
  searchParams,
}: {
  searchParams?: Promise<{ period?: string }>;
}) {
  const teacher = await requireTeacher();
  const [periods, params] = await Promise.all([listAcademicPeriods(), searchParams]);
  const selectedPeriod = periods.find((period) => period.id === params?.period)
    ?? periods.find((period) => period.isActive)
    ?? periods[0];
  const now = new Date();
  const { today, activeCourses, todayCourses, upcoming, standardCourses, alertStudentCount, hasCourses, hasSchedule } =
    await getTeacherDashboardData(teacher.id, now, selectedPeriod?.id);
  const [activeCourse] = activeCourses;
  const hasMultipleActiveCourses = activeCourses.length > 1;

  const todayWeekday = weekdayForSessionDate(today);
  const startableTodayCourses = todayCourses.flatMap((course) => {
    if (!course.canStartToday) return [];
    return [{
      ...course,
      todayScheduleLabel: course.scheduleLabel,
      todaySlots: course.attendanceMode === "STANDARD"
        ? course.scheduleSlots.filter((slot) => slot.weekday === todayWeekday)
        : [],
      ...(course.attendanceMode === "PREPARATORY" && course.nextPeriod
        ? { initialCalendarSlot: { sessionDate: today, lessonPeriod: course.nextPeriod } }
        : {}),
    }];
  });
  const todayCourseIds = new Set(startableTodayCourses.map((course) => course.id));
  const attendanceCourses = [
    ...startableTodayCourses,
    ...standardCourses.filter((course) => !todayCourseIds.has(course.id)),
  ];
  const initialAttendanceCourseId = pickCurrentCourseId(attendanceCourses, istanbulTimeOfDay(now));

  return (
    <PageContainer width="wide" className="@container sm:py-9 lg:px-10">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <time dateTime={today} className="text-sm font-medium text-on-surface-variant">
            {dateFormatter.format(now)}
          </time>
          <h1 className="mt-1.5 text-[clamp(2rem,4vw,3rem)] leading-tight font-bold tracking-[-0.045em] text-on-surface">
            Derslerim
          </h1>
        </div>
        <div className="flex w-full flex-wrap items-end justify-start gap-3 sm:w-auto sm:justify-end">
          {selectedPeriod && (
            <AcademicPeriodSelect
              periods={periods.map(({ id, name }) => ({ id, name }))}
              selectedId={selectedPeriod.id}
            />
          )}
          {activeCourse ? (
            <Link
              href={hasMultipleActiveCourses ? "#acik-yoklamalar" : `/ogretmen/ders/${activeCourse.id}/yoklama`}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#97d8b9] bg-[#ebfaf2] px-3.5 text-sm font-semibold text-[#155a40] transition-colors hover:bg-[#dcf5e7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="size-2 rounded-full bg-[#238657]" aria-hidden="true" />
              {hasMultipleActiveCourses ? `${activeCourses.length} açık yoklama` : "Yoklamaya dön"}
              <MaterialIcon name="arrow_forward" className="text-[17px]" />
            </Link>
          ) : (
            <span className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 text-sm font-medium text-on-surface-variant">
              <span className="size-2 rounded-full bg-on-surface-variant/65" aria-hidden="true" />
              Açık yoklama yok
            </span>
          )}
        </div>
      </header>

      <div className="mt-6 grid items-stretch gap-4 @min-[720px]:grid-cols-[minmax(0,1.23fr)_minmax(0,1fr)]">
        <section
          aria-labelledby="quick-attendance-title"
          className="relative isolate flex min-w-0 flex-col overflow-hidden rounded-2xl bg-[#102246] p-5 text-white sm:p-7 @min-[720px]:min-h-[390px]"
        >
          <div aria-hidden="true" className="pointer-events-none absolute top-6 right-6 -z-10 grid grid-cols-2 gap-3 text-[#9ab8eb]/10 sm:gap-4">
            {[0, 1, 2].map((square) => (
              <span
                key={square}
                className="flex size-12 items-center justify-center border-[7px] border-current last:col-start-2 sm:size-17 sm:border-[9px]"
              >
                <span className="size-3 bg-current sm:size-4" />
              </span>
            ))}
          </div>
          <div className="flex size-14 items-center justify-center rounded-xl bg-white/12">
            <MaterialIcon name="qr_code_scanner" className="text-[30px]" />
          </div>
          <h2 id="quick-attendance-title" className="mt-5 text-3xl leading-tight font-bold tracking-tight sm:text-[2.4rem]">
            Yoklama başlat
          </h2>
          <div className="mt-auto pt-7">
            {attendanceCourses.length > 0 ? (
              <DashboardAttendancePicker courses={attendanceCourses} initialCourseId={initialAttendanceCourseId} />
            ) : (
              <>
                <p className="mb-4 text-sm text-white/80">
                  {hasCourses ? "Şu anda başlatılabilecek bir yoklama yok." : "Yoklamaya başlamak için bir ders ekleyin."}
                </p>
                <Link
                  href="/ogretmen/dersler"
                  className="flex min-h-12 w-fit items-center gap-2 rounded-lg bg-white/12 px-4 text-sm font-semibold text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-300"
                >
                  Ders ayarları <MaterialIcon name="arrow_forward" className="text-[17px]" />
                </Link>
              </>
            )}
          </div>
        </section>

        <section
          aria-labelledby="lesson-plan-title"
          className="min-w-0 rounded-2xl border border-outline-variant bg-surface-container-lowest p-5 sm:p-7"
        >
          <div className="flex items-center justify-between gap-3 pb-5">
            <h2 id="lesson-plan-title" className="text-2xl font-bold tracking-tight text-on-surface">Ders planı</h2>
            <MaterialIcon name="calendar_today" className="text-[23px] text-on-surface-variant" />
          </div>
          <div className="flex items-start gap-4 border-t border-outline-variant py-5">
            <DateTile date={today} />
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-bold leading-6 text-on-surface">Bugün</h3>
              {todayCourses.length === 0 ? (
                <div className="mt-1">
                  <p className="text-sm text-on-surface-variant">
                    {hasCourses && !hasSchedule ? "Ders programı tanımlı değil" : "Bugün planlı ders yok"}
                  </p>
                  {hasCourses && !hasSchedule && (
                    <Link
                      href="/ogretmen/dersler"
                      className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      Ders ayarlarından gün ve saat ekleyin
                      <MaterialIcon name="arrow_forward" className="text-sm" />
                    </Link>
                  )}
                </div>
              ) : (
                <ul className="mt-2 space-y-3">
                  {todayCourses.map((course) => (
                    <li key={course.id} className="[overflow-wrap:anywhere]">
                      <p className="text-sm font-semibold text-on-surface">
                        <span className="text-secondary">{course.code}</span> · {course.name}
                      </p>
                      <p className="text-xs leading-5 text-on-surface-variant">
                        {course.scheduleLabel}
                        {course.active
                          ? " · Yoklama açık"
                          : course.attendanceMode === "PREPARATORY" && !course.nextPeriod
                            ? " · Yoklamalar tamamlandı"
                            : !course.canStartToday
                              ? " · Dönem oturumları tamamlandı"
                              : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          {upcoming && (
            <div className="flex items-start gap-4 border-t border-outline-variant pt-5">
              <DateTile date={upcoming.date} />
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold leading-6 text-on-surface">
                  {weekdayFormatter.format(parseSessionDate(upcoming.date))}
                </h3>
                <ul className="mt-2 space-y-3">
                  {upcoming.courses.map((course) => (
                    <li key={course.id} className="[overflow-wrap:anywhere]">
                      <p className="text-sm font-semibold text-on-surface">
                        <span className="text-secondary">{course.code}</span> · {course.name}
                      </p>
                      <p className="text-xs leading-5 text-on-surface-variant">{course.scheduleLabel}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      </div>

      {hasMultipleActiveCourses && (
        <section id="acik-yoklamalar" aria-labelledby="active-attendance-title" className="mt-6 scroll-mt-24 rounded-2xl border border-outline-variant bg-surface-container-lowest p-5 sm:p-7">
          <h2 id="active-attendance-title" className="text-lg font-bold text-on-surface">Açık yoklamalar</h2>
          <ul className="mt-3 divide-y divide-outline-variant">
            {activeCourses.map((course) => (
              <li key={course.id} className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <p className="text-sm font-semibold text-on-surface">{course.code} · {course.name}</p>
                  <p className="mt-0.5 text-xs text-on-surface-variant">{formatTurkeyDateTime(course.startedAt)}</p>
                </div>
                <ButtonLink href={`/ogretmen/ders/${course.id}/yoklama`} variant="secondary" size="sm">
                  Yoklamaya dön
                </ButtonLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      {alertStudentCount > 0 && (
        <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <MaterialIcon name="warning" className="mt-0.5 text-lg text-amber-700" />
          <div>
            <p className="text-sm text-amber-900">
              <strong>{alertStudentCount} öğrenci kaydı</strong> devamsızlık sınırına ulaştı.
            </p>
            <Link href="/ogretmen/dersler" className="mt-1 inline-block text-xs font-medium text-amber-900 underline underline-offset-4">
              Ders raporlarına git
            </Link>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
