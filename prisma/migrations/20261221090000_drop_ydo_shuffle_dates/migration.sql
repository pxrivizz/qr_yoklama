-- Shuffle listelerinin tarihi yoktur: bir hazırlık dersi yalnızca dönemi ve
-- shuffle numarasıyla (1. veya 2. liste) tanımlanır.
ALTER TABLE "Course" DROP CONSTRAINT "Course_ydo_block_check";
ALTER TABLE "Course"
  ADD CONSTRAINT "Course_ydo_block_check" CHECK (
    "ydoPhase" IS NULL
    OR (
      "attendanceMode" = 'PREPARATORY'
      AND "academicPeriodId" IS NOT NULL
      AND "ydoPhase" IN (1, 2)
    )
  );

ALTER TABLE "Course" DROP COLUMN "ydoStartsOn", DROP COLUMN "ydoEndsOn";
