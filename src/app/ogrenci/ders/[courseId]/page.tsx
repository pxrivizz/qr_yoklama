import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { CourseDetailView } from "@/components/student/course-detail-view";
import { getStudentCourseAttendanceDetail } from "@/lib/students/attendance-service";
import { requireStudent } from "@/lib/auth/authorization";

type PageProps = {
  params: Promise<{ courseId: string }>;
};

export default async function StudentCourseDetailPage({ params }: PageProps) {
  const student = await requireStudent();

  const { courseId } = await params;

  let detail;
  try {
    detail = await getStudentCourseAttendanceDetail(student.id, courseId);
  } catch {
    redirect("/ogrenci");
  }

  return (
    <PageContainer width="compact">
      <CourseDetailView initialData={detail} />
    </PageContainer>
  );
}
