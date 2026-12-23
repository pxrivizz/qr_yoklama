/** Crockford Base32: QR'ın sık olmayan "alfasayısal" kipine uyar, I/L/O/U içermez. */
export const QR_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const QR_CODE_LENGTH = 20;

const CODE_PATH = new RegExp(`^/t/([${QR_CODE_ALPHABET}]{${QR_CODE_LENGTH}})/?$`, "i");

/**
 * Tahtadaki QR'ın bağlantısı. Tamamı büyük harftir: QR böylece harf başına daha az yer kullanır.
 * next.config.ts içindeki yönlendirme /T/KOD adresini /tara sayfasına götürür.
 */
export function buildAttendanceScanUrl(appUrl: string, token: string) {
  return `${new URL(appUrl).origin}/T/${token}`.toUpperCase();
}

/** Okunan QR yoklama bağlantısıysa kodu, değilse null döner. */
export function parseAttendanceScanUrl(rawValue: string): string | null {
  try {
    return CODE_PATH.exec(new URL(rawValue.trim()).pathname)?.[1].toUpperCase() ?? null;
  } catch {
    return null;
  }
}
