import { requireTeacher } from "@/lib/auth/authorization";
import { courseAccessWhere, requireCoursePermission } from "@/lib/courses/permissions";
import { prisma } from "@/lib/db";
import { parseEnrollmentWorkbookDetails } from "@/lib/enrollments/excel-parser";
import { previewEnrollments } from "@/lib/enrollments/service";
import { readEnrollmentExcelFile } from "@/lib/enrollments/upload";
import { apiErrorResponse } from "@/lib/http/api-error";

export const runtime = "nodejs";

type Context = { params: Promise<{ courseId: string }> };

export async function POST(request: Request, context: Context) {
  try {
    const teacher = await requireTeacher();
    const { courseId } = await context.params;
    await requireCoursePermission(teacher.id, courseId, "ENROLLMENT_MANAGE");
    const file = await readEnrollmentExcelFile(request);
    const workbook = await parseEnrollmentWorkbookDetails(await file.arrayBuffer());
    const preview = await previewEnrollments(teacher.id, courseId, workbook.rows);
    const canEditCarried = Boolean(await prisma.course.findFirst({
      where: { id: courseId, ...courseAccessWhere(teacher.id, "COURSE_MANAGE") },
      select: { id: true },
    }));
    return Response.json({
      data: {
        rows: preview.rows,
        summary: preview.summary,
        metadata: workbook.metadata,
        ydoPhase: preview.ydoPhase,
        canEditCarried,
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
