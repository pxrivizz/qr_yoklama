import { ApiError } from "../http/api-error";
import { readRequestBytes } from "../http/request-body";

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export async function readEnrollmentUpload(request: Request): Promise<FormData> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
    throw new ApiError(415, "UNSUPPORTED_FILE", "Excel dosyası form verisi olarak gönderilmelidir.");
  }
  const bytes = await readRequestBytes(request, MAX_FILE_SIZE_BYTES + 100_000);
  try {
    return await new Response(bytes, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new ApiError(400, "INVALID_FORM", "Excel yükleme isteği okunamadı.");
  }
}

export async function readEnrollmentExcelFile(request: Request): Promise<File> {
  return getEnrollmentExcelFile(await readEnrollmentUpload(request));
}

export function getEnrollmentExcelFile(formData: FormData): File {
  const file = formData.get("file");
  if (!(file instanceof File)) {
    throw new ApiError(422, "FILE_REQUIRED", "Bir Excel dosyası seçmelisiniz.");
  }
  if (file.size === 0) {
    throw new ApiError(422, "EMPTY_FILE", "Seçilen dosya boş.");
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new ApiError(413, "FILE_TOO_LARGE", "Excel dosyası en fazla 5 MB olabilir.");
  }
  const lowerName = file.name.toLocaleLowerCase("tr-TR");
  if (!lowerName.endsWith(".xlsx") && !lowerName.endsWith(".xls")) {
    throw new ApiError(415, "UNSUPPORTED_FILE", "Yalnızca .xls ve .xlsx dosyaları desteklenir.");
  }

  return file;
}
