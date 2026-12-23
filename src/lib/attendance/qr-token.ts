import { createHash, randomBytes } from "node:crypto";

import { QR_CODE_ALPHABET, QR_CODE_LENGTH } from "@/lib/attendance/scan-url";

/** Öğrencinin okuttuğu kod bu süre boyunca geçerlidir. */
export const QR_TOKEN_LIFETIME_SECONDS = 60;
/** Tahtadaki kod bu sürede bir yenilenir; son anda okutan öğrenciye kalan süre pay olur. */
export const QR_TOKEN_REFRESH_SECONDS = 40;

export function hashTokenValue(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Tahmin edilemeyen (100 bit) kısa kod. Oturum ve süre bilgisi kodda değil QrToken kaydındadır;
 * kod ne kadar kısaysa QR kareleri o kadar büyür ve uzaktan, yandan o kadar rahat okunur.
 */
export function issueQrToken(now = new Date()) {
  // 256, 32'ye tam bölündüğü için her karakter eşit olasılıklıdır.
  const token = Array.from(randomBytes(QR_CODE_LENGTH), (byte) => QR_CODE_ALPHABET[byte % 32]).join("");
  return {
    token,
    issuedAt: now,
    expiresAt: new Date(now.getTime() + QR_TOKEN_LIFETIME_SECONDS * 1000),
    nonceHash: hashTokenValue(token),
  };
}

/** Kodun tahtada yenileneceği an. */
export function qrTokenRefreshAt(expiresAt: Date) {
  return new Date(expiresAt.getTime() - (QR_TOKEN_LIFETIME_SECONDS - QR_TOKEN_REFRESH_SECONDS) * 1000);
}
