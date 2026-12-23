import { requireTeacher } from "@/lib/auth/authorization";
import { requireCoursePermission } from "@/lib/courses/permissions";
import { parseEnrollmentWorkbookDetails } from "@/lib/enrollments/excel-parser";
import { importEnrollments } from "@/lib/enrollments/service";
import { getEnrollmentExcelFile, getYdoCarriedEntries, readEnrollmentUpload } from "@/lib/enrollments/upload";
import { apiErrorResponse } from "@/lib/http/api-error";
import { getRequestContext } from "@/lib/http/request-context";

export const runtime = "nodejs";

type Context = { params: Promise<{ courseId: string }> };

export async function POST(request: Request, context: Context) {
  try {
    const teacher = await requireTeacher();
    const { courseId } = await context.params;
    await requireCoursePermission(teacher.id, courseId, "ENROLLMENT_MANAGE");
    const form = await readEnrollmentUpload(request);
    const file = getEnrollmentExcelFile(form);
    const workbook = await parseEnrollmentWorkbookDetails(await file.arrayBuffer());
    const summary = await importEnrollments(
      teacher.id,
      courseId,
      workbook.rows,
      getRequestContext(request),
      { carriedEntries: getYdoCarriedEntries(form) },
    );
    return Response.json({ data: summary }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
