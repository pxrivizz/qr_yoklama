import ipaddr from "ipaddr.js";
import { z } from "zod";

import { attendancePolicySchema } from "@/lib/attendance/policy";
import { isYdoPhase, YDO_FIRST_PHASE, YDO_YEARLY_LIMIT_MAX } from "@/lib/ydo/absence";
import { ydoBlockSchema } from "@/lib/ydo/schema";

const STANDARD_LIMIT_MAX = 100;

/**
 * Devamsızlık hakkı kuralı:
 * - Normal ve YDO dışı hazırlık derslerinde 1–100 arası zorunlu.
 * - 0. Shuffle'da yıllık hak (saat) 1–500 arası zorunlu.
 * - 1., 2. ve 3. Shuffle'da hak girilmez; yıllık hak 0. Shuffle'dan gelir.
 */
export function courseLimitIssue(limit: number | null | undefined, ydoPhase: number | null | undefined) {
  if (isYdoPhase(ydoPhase) && ydoPhase !== YDO_FIRST_PHASE) {
    return limit == null ? null : "1., 2. ve 3. Shuffle'da devamsızlık hakkı girilmez; yıllık hak 0. Shuffle'dan gelir.";
  }
  if (limit == null) {
    return ydoPhase === YDO_FIRST_PHASE ? "Yıllık devamsızlık hakkını girin." : "Devamsızlık hakkını girin.";
  }
  const max = ydoPhase === YDO_FIRST_PHASE ? YDO_YEARLY_LIMIT_MAX : STANDARD_LIMIT_MAX;
  return limit > max
    ? ydoPhase === YDO_FIRST_PHASE
      ? `Yıllık devamsızlık hakkı 1 ile ${max} saat arasında olmalıdır.`
      : `Devamsızlık hakkı 1 ile ${max} arasında olmalıdır.`
    : null;
}

const cidrSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => {
    try {
      ipaddr.parseCIDR(value);
      return true;
    } catch {
      return false;
    }
  }, "Geçerli bir IPv4 veya IPv6 CIDR aralığı girin.");

const preparatoryDayPlanSchema = z.object({
  weekday: z.number().int().min(1).max(5),
  lessonCount: z.number().int().min(0).max(16),
}).strict();

const scheduleTimeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Saat bilgisini SS:DD biçiminde girin.");

export const courseScheduleSlotSchema = z
  .object({
    weekday: z.number().int().min(1).max(7),
    startTime: scheduleTimeSchema,
    endTime: scheduleTimeSchema.nullable().optional(),
  })
  .strict()
  .refine((slot) => !slot.endTime || slot.endTime > slot.startTime, {
    path: ["endTime"],
    message: "Bitiş saati başlangıç saatinden sonra olmalıdır.",
  });

const courseFields = {
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .transform((value) => value.toLocaleUpperCase("tr-TR"))
    .pipe(z.string().regex(/^[A-Z0-9ÇĞİÖŞÜ_-]+$/u)),
  branchCode: z.string().trim().max(24)
    .transform((value) => value.toLocaleUpperCase("tr-TR"))
    .pipe(z.string().regex(/^[\p{L}\p{N}_-]*$/u, "Şube kodunda yalnızca harf, rakam, tire ve alt çizgi kullanın."))
    .optional(),
  schoolLat: z.number().min(-90).max(90),
  schoolLng: z.number().min(-180).max(180),
  allowedRadiusMeters: z.number().int().min(10).max(2_000),
  // An empty list explicitly disables the school-network restriction.
  allowedIpRanges: z.array(cidrSchema).max(20),
  weeklySessionCount: z.number().int().min(1).max(112),
  totalWeeks: z.number().int().min(1).max(52),
  attendanceMode: z.enum(["STANDARD", "PREPARATORY"]),
  preparatoryDayPlans: z.array(preparatoryDayPlanSchema).max(7),
  scheduleSlots: z.array(courseScheduleSlotSchema).max(14).optional(),
  mandatoryAlertLimit: z.number().int().min(1).max(YDO_YEARLY_LIMIT_MAX).nullable(),
  attendancePolicy: attendancePolicySchema.optional(),
  ydo: ydoBlockSchema.optional(),
};

function validateAttendanceMode(
  value: {
    attendanceMode?: "STANDARD" | "PREPARATORY";
    ydo?: z.infer<typeof ydoBlockSchema>;
    preparatoryDayPlans?: Array<{ weekday: number; lessonCount: number }>;
    weeklySessionCount?: number;
    allowedIpRanges?: string[];
    attendancePolicy?: z.infer<typeof attendancePolicySchema>;
  },
  context: z.RefinementCtx,
) {
  if (value.attendanceMode === "STANDARD" && value.ydo) {
    context.addIssue({
      code: "custom",
      path: ["ydo"],
      message: "YDO shuffle listesi yalnızca hazırlık derslerinde seçilebilir.",
    });
  }
  if (value.attendanceMode === "STANDARD" && (value.preparatoryDayPlans?.length ?? 0) > 0) {
    context.addIssue({
      code: "custom",
      path: ["preparatoryDayPlans"],
      message: "Normal derslerde hazırlık sınıfı programı kullanılmaz.",
    });
  }
  if (value.attendanceMode === "STANDARD" && (value.weeklySessionCount ?? 0) > 10) {
    context.addIssue({
      code: "custom",
      path: ["weeklySessionCount"],
      message: "Normal derslerde haftalık yoklama 1 ile 10 arasında olmalıdır.",
    });
  }
  if (value.attendanceMode === "PREPARATORY") {
    const plans = value.preparatoryDayPlans ?? [];
    const weekdays = new Set(plans.map((plan) => plan.weekday));
    if (plans.length !== 5 || weekdays.size !== 5) {
      context.addIssue({
        code: "custom",
        path: ["preparatoryDayPlans"],
        message: "Hazırlık programında hafta içindeki her gün bir kez tanımlanmalıdır.",
      });
    }
    const weeklyTotal = plans.reduce((total, plan) => total + plan.lessonCount, 0);
    if (weeklyTotal === 0) {
      context.addIssue({
        code: "custom",
        path: ["preparatoryDayPlans"],
        message: "Hazırlık programında en az bir gün için ders sayısı girin.",
      });
    }
  }
  if (
    value.attendancePolicy?.networkMode !== undefined &&
    value.attendancePolicy.networkMode !== "DISABLED" &&
    value.allowedIpRanges !== undefined &&
    value.allowedIpRanges.length === 0
  ) {
    context.addIssue({
      code: "custom",
      path: ["allowedIpRanges"],
      message: "Ağ doğrulaması etkinken en az bir izin verilen IP aralığı girin.",
    });
  }
}

export const createCourseSchema = z
  .object(courseFields)
  .strict()
  .superRefine(validateAttendanceMode)
  .superRefine((value, context) => {
    const issue = courseLimitIssue(value.mandatoryAlertLimit, value.ydo?.phase);
    if (issue) context.addIssue({ code: "custom", path: ["mandatoryAlertLimit"], message: issue });
  });

export const updateCourseSchema = z
  .object(courseFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Güncellenecek en az bir alan gönderilmelidir.",
  })
  .superRefine(validateAttendanceMode);

export type CreateCourseInput = z.infer<typeof createCourseSchema>;
export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;
