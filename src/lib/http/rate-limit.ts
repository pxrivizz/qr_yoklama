import { ApiError } from "./api-error";

type Bucket = { count: number; resetAt: number };

const globalRateLimits = globalThis as typeof globalThis & {
  __okulYoklamaRateLimits?: Map<string, Bucket>;
};
const MAX_BUCKETS = 50_000;
let nextCleanupAt = 0;

const buckets = globalRateLimits.__okulYoklamaRateLimits ?? new Map<string, Bucket>();
globalRateLimits.__okulYoklamaRateLimits = buckets;

export function enforceRateLimit(
  key: string,
  options: { limit: number; windowMs: number },
) {
  const now = Date.now();
  if (now >= nextCleanupAt) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
    nextCleanupAt = now + 60_000;
  }

  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    if (!current && buckets.size >= MAX_BUCKETS) {
      throw new ApiError(429, "RATE_LIMITED", "Çok fazla istek gönderildi. Lütfen biraz bekleyin.");
    }
    buckets.set(key, { count: 1, resetAt: now + options.windowMs });
    return;
  }

  if (current.count >= options.limit) {
    throw new ApiError(429, "RATE_LIMITED", "Çok fazla istek gönderildi. Lütfen biraz bekleyin.");
  }
  current.count += 1;
}

export function resetRateLimit(key: string) {
  buckets.delete(key);
}
