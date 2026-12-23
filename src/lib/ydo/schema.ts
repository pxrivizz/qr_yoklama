import { z } from "zod";

import { YDO_CARRIED_HOURS_MAX, YDO_YEARLY_LIMIT_MAX, YDO_YEARLY_LIMIT_MIN } from "./absence";

export const ydoBlockSchema = z.object({
  phase: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)], {
    error: "Shuffle listesini (0., 1., 2. veya 3. Shuffle) seçin.",
  }),
}).strict();

export const ydoAbsenceSchema = z.object({
  carriedHours: z.number().int().min(0).max(YDO_CARRIED_HOURS_MAX).nullable().optional(),
  localHours: z.number().int().min(0).max(5_000).optional(),
  yearlyLimit: z
    .number()
    .int()
    .min(YDO_YEARLY_LIMIT_MIN, `Yıllık hak en az ${YDO_YEARLY_LIMIT_MIN} saat olmalıdır.`)
    .max(YDO_YEARLY_LIMIT_MAX, `Yıllık hak en fazla ${YDO_YEARLY_LIMIT_MAX} saat olabilir.`)
    .nullable()
    .optional(),
  reason: z.string().trim().min(3).max(500),
}).strict().refine(
  (value) => value.carriedHours !== undefined || value.localHours !== undefined || value.yearlyLimit !== undefined,
  { message: "Düzeltilecek devamsızlık alanını seçin." },
);

/** Excel önizlemesinde değiştirilen devreden saatler: öğrenci no → saat; null: sistem değerine dön. */
export const ydoCarriedEntriesSchema = z.record(
  z.string().min(1).max(50),
  z.number().int().min(0).max(YDO_CARRIED_HOURS_MAX).nullable(),
);

export type YdoCarriedEntries = z.infer<typeof ydoCarriedEntriesSchema>;
export type YdoBlockInput = z.infer<typeof ydoBlockSchema>;
