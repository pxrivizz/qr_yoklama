import { PageContainer } from "@/components/layout/page-container";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { CourseCreateModal } from "@/components/teacher/course-create-modal";
import { CourseListItem } from "@/components/teacher/course-list-item";
import { listAcademicPeriods } from "@/lib/academic-periods/service";
import { listTeacherCourses } from "@/lib/courses/service";
import { requireTeacher } from "@/lib/auth/authorization";

type PageProps = {
  searchParams?: Promise<{ search?: string }>;
};

export default async function TeacherCoursesPage({ searchParams }: PageProps) {
  const [teacher, params, periods] = await Promise.all([
    requireTeacher(),
    searchParams,
    listAcademicPeriods(),
  ]);
  const activePeriod = periods.find((period) => period.isActive);

  const allCourses = await listTeacherCourses(teacher.id);
  const search = params?.search?.trim().toLocaleLowerCase("tr-TR");
  const courses = search
    ? allCourses.filter(
        (course) =>
          course &&
          (course.name.toLocaleLowerCase("tr-TR").includes(search) ||
            course.code.toLocaleLowerCase("tr-TR").includes(search)),
      )
    : allCourses;

  return (
    <PageContainer width="wide">
      <div className="mb-stack-lg flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-h1 text-h1 text-on-surface">Ders ayarları</h1>
          <p className="mt-2 max-w-2xl font-body-md text-body-md leading-6 text-on-surface-variant sm:text-body-lg">
            Öğrenci listelerine, yoklama geçmişine ve ders ayarlarına ulaşın.
          </p>
        </div>
        <CourseCreateModal
          activePeriod={
            activePeriod
              ? { name: activePeriod.name, startsOn: activePeriod.startsOn.toISOString().slice(0, 10) }
              : null
          }
        />
      </div>

      {courses.length === 0 ? (
        <Card className="p-4">
          <EmptyState
            title={search ? "Aramanıza uygun ders bulunamadı" : "Henüz ders eklenmedi"}
            description={search
              ? "Ders adı veya koduyla tekrar arayın."
              : "Dersinizi oluşturduktan sonra Excel dosyasından öğrenci listenizi yükleyebilirsiniz."}
            action={search ? { label: "Tüm dersleri göster", href: "/ogretmen/dersler" } : undefined}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="border-b border-outline-variant/60 bg-surface-container-low/50 px-4 py-3 font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant sm:px-5">
            Tüm Dersler ({courses.length})
          </div>
          <div className="stagger-children divide-y divide-outline-variant/60">
            {courses.map((course) => course && <CourseListItem key={course.id} course={course} />)}
          </div>
        </Card>
      )}
    </PageContainer>
  );
}
