import { requireAdmin } from "@/lib/auth/authorization";
import { academicPeriodInputSchema } from "@/lib/academic-periods/schema";
import { createAcademicPeriod, listAcademicPeriods } from "@/lib/academic-periods/service";
import { apiErrorResponse } from "@/lib/http/api-error";
import { readJsonBody } from "@/lib/http/request-body";

export async function GET() {
  try {
    await requireAdmin();
    return Response.json({ data: await listAcademicPeriods() });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const input = academicPeriodInputSchema.parse(await readJsonBody(request));
    const period = await createAcademicPeriod(input);
    return Response.json({ data: period }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
