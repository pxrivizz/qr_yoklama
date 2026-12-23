import { requireTeacher } from "@/lib/auth/authorization";
import { createCourseSchema } from "@/lib/courses/schema";
import {
  createTeacherCourse,
  listTeacherCourses,
} from "@/lib/courses/service";
import { parseEnrollmentWorkbookDetails } from "@/lib/enrollments/excel-parser";
import { getEnrollmentExcelFile, getYdoCarriedEntries, readEnrollmentUpload } from "@/lib/enrollments/upload";
import { ApiError, apiErrorResponse } from "@/lib/http/api-error";
import { getRequestContext } from "@/lib/http/request-context";
import { readJsonBody } from "@/lib/http/request-body";

export async function GET() {
  try {
    const teacher = await requireTeacher();
    const courses = await listTeacherCourses(teacher.id);
    return Response.json({ data: courses });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const teacher = await requireTeacher();
    const contentType = request.headers.get("content-type") ?? "";
    const isExcelUpload = contentType.toLowerCase().startsWith("multipart/form-data;");
    const form = isExcelUpload ? await readEnrollmentUpload(request) : undefined;

    const serializedCourse = form?.get("course");
    if (form && (typeof serializedCourse !== "string" || serializedCourse.length > 64 * 1024)) {
      throw new ApiError(422, "INVALID_COURSE_DATA", "Ders bilgileri eksik veya geçersiz.");
    }

    let courseData: unknown;
    if (typeof serializedCourse === "string") {
      try {
        courseData = JSON.parse(serializedCourse);
      } catch {
        throw new ApiError(400, "INVALID_JSON", "Ders bilgileri okunamadı.");
      }
    } else {
      courseData = await readJsonBody(request);
    }

    const input = createCourseSchema.parse(courseData);
    const workbook = form
      ? await parseEnrollmentWorkbookDetails(await getEnrollmentExcelFile(form).arrayBuffer())
      : undefined;
    const course = await createTeacherCourse(
      teacher.id,
      input,
      getRequestContext(request),
      workbook?.rows,
      form && getYdoCarriedEntries(form),
    );
    return Response.json({ data: course }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
