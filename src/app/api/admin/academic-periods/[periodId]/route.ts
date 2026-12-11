import { requireAdmin } from "@/lib/auth/authorization";
import { academicPeriodActivationSchema } from "@/lib/academic-periods/schema";
import { activateAcademicPeriod } from "@/lib/academic-periods/service";
import { apiErrorResponse } from "@/lib/http/api-error";
import { readJsonBody } from "@/lib/http/request-body";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ periodId: string }> },
) {
  try {
    await requireAdmin();
    academicPeriodActivationSchema.parse(await readJsonBody(request));
    const { periodId } = await context.params;
    return Response.json({ data: await activateAcademicPeriod(periodId) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
