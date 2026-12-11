import "server-only";

import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/http/api-error";

import type { AcademicPeriodInput } from "./schema";

const academicPeriodSelect = {
  id: true,
  name: true,
  startsOn: true,
  endsOn: true,
  isActive: true,
  _count: { select: { courses: true } },
} as const;

export async function listAcademicPeriods() {
  return prisma.academicPeriod.findMany({
    orderBy: [{ isActive: "desc" }, { startsOn: "desc" }],
    select: academicPeriodSelect,
  });
}

export async function createAcademicPeriod(input: AcademicPeriodInput) {
  return prisma.$transaction(async (tx) => {
    if (input.isActive) {
      await tx.academicPeriod.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      });
    }

    return tx.academicPeriod.create({
      data: {
        name: input.name,
        startsOn: new Date(`${input.startsOn}T00:00:00.000Z`),
        endsOn: new Date(`${input.endsOn}T00:00:00.000Z`),
        isActive: input.isActive,
      },
      select: academicPeriodSelect,
    });
  });
}

export async function activateAcademicPeriod(periodId: string) {
  return prisma.$transaction(async (tx) => {
    const period = await tx.academicPeriod.findUnique({
      where: { id: periodId },
      select: { id: true },
    });
    if (!period) throw new ApiError(404, "ACADEMIC_PERIOD_NOT_FOUND", "Akademik dönem bulunamadı.");

    await tx.academicPeriod.updateMany({
      where: { isActive: true, id: { not: periodId } },
      data: { isActive: false },
    });
    return tx.academicPeriod.update({
      where: { id: periodId },
      data: { isActive: true },
      select: academicPeriodSelect,
    });
  });
}

export async function activeAcademicPeriodId() {
  const period = await prisma.academicPeriod.findFirst({
    where: { isActive: true },
    select: { id: true },
  });
  return period?.id;
}
