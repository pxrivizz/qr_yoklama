import Link from "next/link";

import { PageContainer } from "@/components/layout/page-container";
import { DashboardAttendancePicker } from "@/components/teacher/dashboard-attendance-picker";
import { AcademicPeriodSelect } from "@/components/teacher/academic-period-select";
import { ButtonLink } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";
import { parseSessionDate, WEEKDAYS, weekdayForSessionDate } from "@/lib/attendance/slot";
import { requireTeacher } from "@/lib/auth/authorization";
import { getTeacherDashboardData, listTeacherCoursePeriodIds } from "@/lib/dashboard/service";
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
      className="grid size-14 shrink-0 content-center justify-items-center gap-0.5 rounded-xl bg-surface-container-low ring-1 ring-inset ring-line"
    >
      <span className="font-display text-xl leading-none font-semibold tabular-nums text-on-surface">{Number(date.slice(-2))}</span>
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
  const [periods, params, coursePeriodIds] = await Promise.all([
    listAcademicPeriods(),
    searchParams,
    listTeacherCoursePeriodIds(teacher.id),
  ]);
  const defaultPeriod = periods.find((period) => period.isActive) ?? periods[0];
  // Aktif dönemde hocanın dersi yoksa dersinin bulunduğu döneme düş; elle seçim her zaman korunur.
  const fallbackPeriod = defaultPeriod && coursePeriodIds.size > 0 && !coursePeriodIds.has(defaultPeriod.id)
    ? periods.find((period) => coursePeriodIds.has(period.id))
    : undefined;
  const selectedPeriod = periods.find((period) => period.id === params?.period)
    ?? fallbackPeriod
    ?? defaultPeriod;
  const now = new Date();
  const { today, activeCourses, todayCourses, upcoming, allCourses, alertStudentCount, hasCourses, hasSchedule } =
    await getTeacherDashboardData(teacher.id, now, selectedPeriod?.id);
  const [activeCourse] = activeCourses;
  const hasMultipleActiveCourses = activeCourses.length > 1;

  const todayWeekday = weekdayForSessionDate(today);
  // Açılır listede dönemin bütün dersleri olur; bugünkü dersler başta ve saatleriyle gelir.
  const todayAttendanceCourses = todayCourses.map(({ active, ...course }) => ({
    ...course,
    hasActiveSession: Boolean(active),
    todayScheduleLabel: course.scheduleLabel,
    todaySlots: course.attendanceMode === "STANDARD"
      ? course.scheduleSlots.filter((slot) => slot.weekday === todayWeekday)
      : [],
    ...(course.attendanceMode === "PREPARATORY" && course.nextPeriod
      ? { initialCalendarSlot: { sessionDate: today, lessonPeriod: course.nextPeriod } }
      : {}),
  }));
  const todayCourseIds = new Set(todayAttendanceCourses.map((course) => course.id));
  const attendanceCourses = [
    ...todayAttendanceCourses,
    ...allCourses.filter((course) => !todayCourseIds.has(course.id)),
  ];
  const initialAttendanceCourseId = pickCurrentCourseId(attendanceCourses, istanbulTimeOfDay(now));

  return (
    <PageContainer width="wide" className="@container sm:py-9 lg:px-10">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <time dateTime={today} className="text-sm font-medium text-on-surface-variant">
            {dateFormatter.format(now)}
          </time>
          <h1 className="mt-1.5 font-h1 text-h1 text-on-surface">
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
              className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-line bg-surface-container-lowest px-4 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {hasMultipleActiveCourses ? `${activeCourses.length} açık yoklama` : "Yoklamaya dön"}
              <MaterialIcon name="arrow_forward" className="text-[17px]" />
            </Link>
          ) : (
            <span className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-line bg-surface-container-lowest px-4 text-sm font-medium text-on-surface-variant">
              Açık yoklama yok
            </span>
          )}
        </div>
      </header>

      <div className="mt-6 grid items-stretch gap-4 @min-[720px]:grid-cols-[minmax(0,1.23fr)_minmax(0,1fr)]">
        <section
          aria-labelledby="quick-attendance-title"
          className="relative isolate flex min-w-0 flex-col overflow-hidden rounded-[20px] border border-line bg-surface-container-lowest p-6 text-on-surface sm:p-7 @min-[720px]:min-h-[360px]"
        >
          <div className="flex size-12 items-center justify-center rounded-xl bg-accent-container text-accent">
            <MaterialIcon name="qr_code_scanner" className="text-[26px]" />
          </div>
          <h2 id="quick-attendance-title" className="mt-5 font-display text-[clamp(1.75rem,3vw,2rem)] leading-[1.15] font-semibold">
            Yoklama başlat
          </h2>
          <div className="mt-auto pt-7">
            {attendanceCourses.length > 0 ? (
              <DashboardAttendancePicker courses={attendanceCourses} initialCourseId={initialAttendanceCourseId} />
            ) : (
              <>
                <p className="mb-4 text-sm text-on-surface-variant">
                  {hasCourses ? "Şu anda başlatılabilecek bir yoklama yok." : "Yoklamaya başlamak için bir ders ekleyin."}
                </p>
                <Link
                  href="/ogretmen/dersler"
                  className="flex min-h-12 w-fit items-center gap-2 rounded-xl border border-line bg-surface-container-lowest px-5 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  Ders ayarları <MaterialIcon name="arrow_forward" className="text-[17px]" />
                </Link>
              </>
            )}
          </div>
        </section>

        <section
          aria-labelledby="lesson-plan-title"
          className="min-w-0 rounded-[20px] border border-line bg-surface-container-lowest px-6 py-6 sm:px-7"
        >
          <div className="flex items-center justify-between gap-3 pb-4">
            <h2 id="lesson-plan-title" className="text-[17px] font-bold text-on-surface">Ders planı</h2>
            <MaterialIcon name="calendar_today" className="text-xl text-on-surface-variant" />
          </div>
          <div className="flex items-start gap-4 border-t border-line-soft py-4">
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
                      className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-semibold text-on-surface hover:underline"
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
                        <span className="text-on-surface-variant">{course.code}</span> · {course.name}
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
            <div className="flex items-start gap-4 border-t border-line-soft pt-4">
              <DateTile date={upcoming.date} />
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold leading-6 text-on-surface">
                  {weekdayFormatter.format(parseSessionDate(upcoming.date))}
                </h3>
                <ul className="mt-2 space-y-3">
                  {upcoming.courses.map((course) => (
                    <li key={course.id} className="[overflow-wrap:anywhere]">
                      <p className="text-sm font-semibold text-on-surface">
                        <span className="text-on-surface-variant">{course.code}</span> · {course.name}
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
        <section id="acik-yoklamalar" aria-labelledby="active-attendance-title" className="mt-4 scroll-mt-24 rounded-[20px] border border-line bg-surface-container-lowest px-6 py-6 sm:px-7">
          <h2 id="active-attendance-title" className="text-[17px] font-bold text-on-surface">Açık yoklamalar</h2>
          <ul className="mt-3 divide-y divide-line-soft">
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
        <div className="mt-4 flex items-start gap-3 rounded-[20px] border border-warning-line bg-warning-container px-6 py-5">
          <MaterialIcon name="warning" className="mt-0.5 text-xl text-warning" />
          <div>
            <p className="text-sm text-on-warning-container">
              <strong>{alertStudentCount} öğrenci kaydı</strong> devamsızlık sınırına ulaştı.
            </p>
            <Link href="/ogretmen/dersler" className="mt-1.5 inline-block text-[13px] font-semibold text-on-warning-container underline underline-offset-4">
              Ders raporlarına git
            </Link>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
