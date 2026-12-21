-- YDO yıl boyunca dört shuffle'dan oluşur: 0. Shuffle (Yıl Başlangıcı), 1., 2. ve 3. Shuffle.
-- Shuffle'lar akademik döneme bağlı değildir; yıl, öğrencinin 0. Shuffle'dan başlayan
-- aktarım zinciridir. Yıllık devamsızlık hakkı 0. Shuffle dersinde tutulur.

-- Eski dönem bazlı YDO dersleri deneme verisidir: arşivlenir, silinmez.
UPDATE "Enrollment" e
SET "archivedAt" = now()
FROM "Course" c
WHERE e."courseId" = c.id AND c."ydoPhase" IS NOT NULL AND e."archivedAt" IS NULL;

UPDATE "Course"
SET "archivedAt" = now()
WHERE "ydoPhase" IS NOT NULL AND "archivedAt" IS NULL;

ALTER TABLE "Course" DROP CONSTRAINT "Course_ydo_block_check";
ALTER TABLE "Course"
  ADD CONSTRAINT "Course_ydo_block_check" CHECK (
    "ydoPhase" IS NULL
    OR ("attendanceMode" = 'PREPARATORY' AND "ydoPhase" IN (0, 1, 2, 3))
  );

DROP INDEX IF EXISTS "Course_ydo_block_key";
CREATE UNIQUE INDEX "Course_ydo_block_key"
  ON "Course"("teacherId", "code", "branchCode", "ydoPhase")
  WHERE "archivedAt" IS NULL AND "ydoPhase" IS NOT NULL;

ALTER TABLE "Enrollment" ADD COLUMN "ydoYearlyLimitOverride" INTEGER;

ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_ydo_transfer_check";
ALTER TABLE "Enrollment"
  ADD CONSTRAINT "Enrollment_ydo_transfer_check" CHECK (
    (
      "ydoPhase" IS NULL
      AND "ydoPeriodId" IS NULL
      AND "ydoCarriedHours" IS NULL
      AND "ydoSourceEnrollmentId" IS NULL
      AND "ydoCarriedOverride" IS NULL
      AND "ydoYearlyLimitOverride" IS NULL
      AND "ydoLocalAdjustment" = 0
    )
    OR (
      "ydoPhase" IN (0, 1, 2, 3)
      AND ("ydoCarriedHours" IS NULL OR "ydoCarriedHours" >= 0)
      AND ("ydoCarriedOverride" IS NULL OR "ydoCarriedOverride" >= 0)
      AND ("ydoYearlyLimitOverride" IS NULL OR "ydoYearlyLimitOverride" BETWEEN 1 AND 500)
    )
  );

-- Bir kayıt bir sonraki shuffle'a yalnızca bir kez aktarılabilir.
DROP INDEX IF EXISTS "Enrollment_ydo_student_phase_key";
CREATE UNIQUE INDEX "Enrollment_ydo_single_transfer_key"
  ON "Enrollment"("ydoSourceEnrollmentId")
  WHERE "archivedAt" IS NULL AND "ydoSourceEnrollmentId" IS NOT NULL;
