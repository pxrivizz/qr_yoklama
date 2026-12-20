import { redirect } from "next/navigation";
import Link from "next/link";

import { PageContainer } from "@/components/layout/page-container";
import { Card } from "@/components/ui/card";
import { EnrollmentImport } from "@/components/teacher/enrollment-import";
import { AttendanceStartModal } from "@/components/teacher/attendance-start-modal";
import { CourseForm } from "@/components/teacher/course-form";
import { ButtonLink } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";
import { getTeacherCourse } from "@/lib/courses/service";
import { requireTeacher } from "@/lib/auth/authorization";
import { listAcademicPeriods } from "@/lib/academic-periods/service";
import { parseSessionDate, todayInIstanbul } from "@/lib/attendance/slot";
import { isInYdoDateRange } from "@/lib/ydo/service";
import { CourseMembersManager } from "@/components/teacher/course-members-manager";

type PageProps = {
  params: Promise<{ courseId: string }>;
};

export default async function CourseSettingsPage({ params }: PageProps) {
  const teacher = await requireTeacher();

  const { courseId } = await params;
  const [course, periods] = await Promise.all([
    getTeacherCourse(teacher.id, courseId),
    listAcademicPeriods(),
  ]);

  if (!course) redirect("/ogretmen");

  const activePeriod = periods.find((period) => period.isActive);
  const currentRole = course.members.find((member) => member.user.id === teacher.id)?.role;
  const canManageCourse = currentRole === "OWNER" || currentRole === "INSTRUCTOR";
  const canManageAttendance = canManageCourse || currentRole === "ASSISTANT";
  const canStartAttendance = canManageAttendance && isInYdoDateRange(course, parseSessionDate(todayInIstanbul()));

  return (
    <PageContainer>
        <Link href="/ogretmen/dersler" className="inline-flex items-center gap-1 font-label-sm text-label-sm text-on-surface-variant transition-colors duration-200 hover:text-on-surface">
          <MaterialIcon name="arrow_back" /> Ders ayarları
        </Link>
        <div className="mt-4 flex flex-col gap-4 border-b border-outline-variant/60 pb-5 sm:pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-on-surface-variant">{course.code}</p>
            <h1 className="mt-1 max-w-2xl text-balance font-h1 text-h1 text-on-surface">{course.name}</h1>
            <p className="mt-2 font-body-md text-body-md text-on-surface-variant">Ders ayarları ve öğrenci listesi</p>
          </div>
          <div className="flex flex-wrap gap-2 lg:max-w-xl lg:shrink-0 lg:justify-end">
            <ButtonLink href={`/ogretmen/ders/${course.id}/rapor`} variant="secondary">
              {course.ydoPhase ? "Devamsızlık" : "Yoklama raporu"}
            </ButtonLink>
            {canManageAttendance && (
              <ButtonLink href={`/ogretmen/ders/${course.id}/ogrenciler`} variant="secondary">
                Öğrenci listesi
              </ButtonLink>
            )}
            {canManageAttendance && course.hasActiveSession ? (
              <ButtonLink href={`/ogretmen/ders/${course.id}/yoklama`}>
                Yoklamaya dön
              </ButtonLink>
            ) : canStartAttendance ? (
              <AttendanceStartModal
                courseId={course.id}
                courseName={course.name}
                attendanceMode={course.attendanceMode}
                preparatoryDayPlans={course.preparatoryDayPlans}
                totalWeeks={course.totalWeeks}
                weeklySessionCount={course.weeklySessionCount}
                completedSessions={course.completedSessions}
                ydoPhase={course.ydoPhase}
                ydoStartsOn={course.ydoStartsOn}
              />
            ) : null}
            {canManageAttendance && (
              <ButtonLink href={`/ogretmen/ders/${course.id}/manuel`} variant="secondary">
                Manuel yoklama
              </ButtonLink>
            )}
          </div>
        </div>

        <div className="mt-5 grid gap-5">
          {canManageCourse && (
            <Card className="p-4 sm:p-5">
              <h2 className="text-[17px] font-bold text-on-surface">Ders ayarları</h2>
              <p className="mt-1 font-body-md text-body-md text-on-surface-variant">Konum, ağ kuralları ve oturum planlaması.</p>
              <div className="mt-5">
                <CourseForm
                  course={course}
                  activePeriod={
                    activePeriod
                      ? { name: activePeriod.name, startsOn: activePeriod.startsOn.toISOString().slice(0, 10) }
                      : null
                  }
                />
              </div>
            </Card>
          )}

          <Card className="p-4 sm:p-5">
            <h2 className="text-[17px] font-bold text-on-surface">Ders ekibi</h2>
            <p className="mt-1 font-body-md text-body-md text-on-surface-variant">
              Bu derse öğretim elemanı veya asistan ekleyin.
            </p>
            <div className="mt-5">
              <CourseMembersManager
                courseId={course.id}
                currentUserId={teacher.id}
                initialMembers={course.members}
              />
            </div>
          </Card>

          {canManageAttendance && (
            <Card className="p-4 sm:p-5">
              <h2 className="text-[17px] font-bold text-on-surface">Öğrenci listesi</h2>
              <p className="mt-1 font-body-md text-body-md text-on-surface-variant">
                Excel dosyasından öğrenci kayıtlarını içe aktarın. Mevcut kayıtlar güncellenir.
              </p>
              <div className="mt-5">
                <EnrollmentImport courseId={course.id} />
              </div>
            </Card>
          )}
        </div>
    </PageContainer>
  );
}
