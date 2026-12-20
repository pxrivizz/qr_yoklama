import { requireTeacher } from "@/lib/auth/authorization";
import { apiErrorResponse } from "@/lib/http/api-error";
import { readJsonBody } from "@/lib/http/request-body";
import { getRequestContext } from "@/lib/http/request-context";
import { ydoAbsenceSchema } from "@/lib/ydo/schema";
import { updateYdoAbsence } from "@/lib/ydo/service";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ courseId: string; enrollmentId: string }> },
) {
  try {
    const teacher = await requireTeacher();
    const { courseId, enrollmentId } = await params;
    const input = ydoAbsenceSchema.parse(await readJsonBody(request));
    return Response.json({
      data: await updateYdoAbsence(teacher.id, courseId, enrollmentId, input, getRequestContext(request)),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
