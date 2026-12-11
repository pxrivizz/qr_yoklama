import { z } from "zod";

export const academicPeriodInputSchema = z.object({
  name: z.string().trim().min(2, "Dönem adı en az 2 karakter olmalıdır.").max(80),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
  isActive: z.boolean().default(false),
}).strict().superRefine((value, context) => {
  if (value.endsOn < value.startsOn) {
    context.addIssue({
      code: "custom",
      path: ["endsOn"],
      message: "Bitiş tarihi başlangıç tarihinden önce olamaz.",
    });
  }
});

export const academicPeriodActivationSchema = z.object({
  isActive: z.literal(true),
}).strict();

export type AcademicPeriodInput = z.infer<typeof academicPeriodInputSchema>;
