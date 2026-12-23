import { requireTeacher } from "@/lib/auth/authorization";
import { prisma } from "@/lib/db";
import { parseEnrollmentWorkbookDetails } from "@/lib/enrollments/excel-parser";
import { getEnrollmentExcelFile, readEnrollmentUpload } from "@/lib/enrollments/upload";
import { ApiError, apiErrorResponse } from "@/lib/http/api-error";
import { summarizeYearlyLimits } from "@/lib/ydo/absence";
import { ydoBlockSchema } from "@/lib/ydo/schema";
import { getYdoTransferRows, toYdoTransferPreview } from "@/lib/ydo/service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await requireTeacher();
    const form = await readEnrollmentUpload(request);
    const file = getEnrollmentExcelFile(form);
    const workbook = await parseEnrollmentWorkbookDetails(await file.arrayBuffer());
    const rawBlock = form.get("ydo");
    let rows = workbook.rows;
    let ydoPhase: number | undefined;
    let yearlyLimits: ReturnType<typeof summarizeYearlyLimits> | undefined;

    if (rawBlock !== null) {
      if (typeof rawBlock !== "string" || rawBlock.length > 500) {
        throw new ApiError(422, "INVALID_YDO_BLOCK", "YDO shuffle bilgileri geçersiz.");
      }
      let input: unknown;
      try {
        input = JSON.parse(rawBlock);
      } catch {
        throw new ApiError(422, "INVALID_YDO_BLOCK", "YDO shuffle bilgileri okunamadı.");
      }
      const block = { ydoPhase: ydoBlockSchema.parse(input).phase };
      ydoPhase = block.ydoPhase;
      const transfers = await getYdoTransferRows(
        prisma,
        block,
        rows.filter((row) => row.errors.length === 0).map((row) => row.schoolNumber),
      );
      rows = rows.map((row) => {
        const transfer = transfers.get(row.schoolNumber);
        return {
          ...row,
          errors: transfer?.error ? [...row.errors, transfer.error] : row.errors,
          transfer: toYdoTransferPreview(transfer),
        };
      });
      yearlyLimits = summarizeYearlyLimits([...transfers.values()].map((transfer) => transfer.yearlyLimit));
    }

    const validRows = rows.filter((row) => row.errors.length === 0);
    const invalid = rows.length - validRows.length;
    const mandatoryCount = validRows.filter((row) => row.isMandatory).length;
    const optionalCount = validRows.length - mandatoryCount;

    return Response.json({
      data: {
        rows,
        metadata: workbook.metadata,
        ydo: ydoPhase !== undefined ? { phase: ydoPhase, yearlyLimits } : undefined,
        summary: {
          total: rows.length,
          valid: validRows.length,
          invalid,
          mandatoryCount,
          optionalCount,
        },
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
