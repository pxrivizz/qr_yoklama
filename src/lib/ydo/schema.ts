import { z } from "zod";

export const ydoBlockSchema = z.object({
  phase: z.union([z.literal(1), z.literal(2)], {
    error: "Shuffle listesini (1. veya 2. Shuffle) seçin.",
  }),
}).strict();

export const ydoAbsenceSchema = z.object({
  carriedHours: z.number().int().min(0).max(5_000).nullable().optional(),
  localHours: z.number().int().min(0).max(5_000).optional(),
  reason: z.string().trim().min(3).max(500),
}).strict().refine((value) => value.carriedHours !== undefined || value.localHours !== undefined, {
  message: "Düzeltilecek devamsızlık alanını seçin.",
});

export type YdoBlockInput = z.infer<typeof ydoBlockSchema>;
