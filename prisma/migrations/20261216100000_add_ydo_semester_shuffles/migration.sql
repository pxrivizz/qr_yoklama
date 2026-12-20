-- Clean up any legacy wip ydoTerm constraints/indexes/columns if present on dev databases
ALTER TABLE "Course" DROP CONSTRAINT IF EXISTS "Course_ydo_single_transfer_check";
ALTER TABLE "Course" DROP CONSTRAINT IF EXISTS "Course_ydo_block_check";
DROP INDEX IF EXISTS "Course_ydo_block_key";
DROP INDEX IF EXISTS "Course_ydoTerm_ydoPhase_idx";

ALTER TABLE "Enrollment" DROP CONSTRAINT IF EXISTS "Enrollment_ydo_single_transfer_check";
ALTER TABLE "Enrollment" DROP CONSTRAINT IF EXISTS "Enrollment_ydo_transfer_check";
DROP INDEX IF EXISTS "Enrollment_ydo_student_phase_key";
DROP INDEX IF EXISTS "Enrollment_ydoSourceEnrollmentId_idx";

-- Ensure semester-scoped YDO columns exist on Course
ALTER TABLE "Course"
  ADD COLUMN IF NOT EXISTS "ydoPhase" INTEGER,
  ADD COLUMN IF NOT EXISTS "ydoStartsOn" DATE,
  ADD COLUMN IF NOT EXISTS "ydoEndsOn" DATE;

UPDATE "Course"
SET "ydoPhase" = NULL, "ydoStartsOn" = NULL, "ydoEndsOn" = NULL
WHERE "ydoPhase" IS NOT NULL AND ("academicPeriodId" IS NULL OR "attendanceMode" <> 'PREPARATORY' OR "ydoPhase" NOT IN (1, 2, 3) OR "ydoStartsOn" IS NULL);

ALTER TABLE "Course" DROP COLUMN IF EXISTS "ydoTerm";

ALTER TABLE "Course"
  ADD CONSTRAINT "Course_ydo_block_check" CHECK (
    ("ydoPhase" IS NULL AND "ydoStartsOn" IS NULL AND "ydoEndsOn" IS NULL)
    OR (
      "attendanceMode" = 'PREPARATORY'
      AND "academicPeriodId" IS NOT NULL
      AND "ydoPhase" IN (1, 2, 3)
      AND "ydoStartsOn" IS NOT NULL
      AND ("ydoEndsOn" IS NULL OR "ydoEndsOn" > "ydoStartsOn")
    )
  );

DROP INDEX IF EXISTS "Course_active_teacher_code_branch_key";
CREATE UNIQUE INDEX "Course_active_teacher_code_branch_key"
  ON "Course"("teacherId", "code", "branchCode")
  WHERE "archivedAt" IS NULL AND "ydoPhase" IS NULL;
CREATE UNIQUE INDEX "Course_ydo_block_key"
  ON "Course"("teacherId", "code", "branchCode", "academicPeriodId", "ydoPhase")
  WHERE "archivedAt" IS NULL AND "ydoPhase" IS NOT NULL;
CREATE INDEX "Course_academicPeriodId_ydoPhase_idx"
  ON "Course"("academicPeriodId", "ydoPhase");

-- Ensure semester-scoped YDO columns exist on Enrollment
ALTER TABLE "Enrollment"
  ADD COLUMN IF NOT EXISTS "ydoPeriodId" TEXT REFERENCES "AcademicPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN IF NOT EXISTS "ydoPhase" INTEGER,
  ADD COLUMN IF NOT EXISTS "ydoSourceEnrollmentId" TEXT REFERENCES "Enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN IF NOT EXISTS "ydoCarriedHours" INTEGER,
  ADD COLUMN IF NOT EXISTS "ydoCarriedOverride" INTEGER,
  ADD COLUMN IF NOT EXISTS "ydoLocalAdjustment" INTEGER NOT NULL DEFAULT 0;

UPDATE "Enrollment" e
SET "ydoPeriodId" = c."academicPeriodId"
FROM "Course" c
WHERE e."courseId" = c."id" AND e."ydoPhase" IS NOT NULL AND e."ydoPeriodId" IS NULL AND c."academicPeriodId" IS NOT NULL;

UPDATE "Enrollment"
SET "ydoPeriodId" = NULL, "ydoPhase" = NULL, "ydoSourceEnrollmentId" = NULL, "ydoCarriedHours" = NULL, "ydoCarriedOverride" = NULL, "ydoLocalAdjustment" = 0
WHERE "ydoPhase" IS NOT NULL AND ("ydoPeriodId" IS NULL OR "ydoPhase" NOT IN (1, 2, 3));

ALTER TABLE "Enrollment" DROP COLUMN IF EXISTS "ydoTerm";

ALTER TABLE "Enrollment"
  ADD CONSTRAINT "Enrollment_ydo_transfer_check" CHECK (
    (
      "ydoPeriodId" IS NULL
      AND "ydoPhase" IS NULL
      AND "ydoCarriedHours" IS NULL
      AND "ydoSourceEnrollmentId" IS NULL
      AND "ydoCarriedOverride" IS NULL
      AND "ydoLocalAdjustment" = 0
    )
    OR (
      "ydoPeriodId" IS NOT NULL
      AND "ydoPhase" IN (1, 2, 3)
      AND ("ydoCarriedHours" IS NULL OR "ydoCarriedHours" >= 0)
      AND ("ydoCarriedOverride" IS NULL OR "ydoCarriedOverride" >= 0)
    )
  );

CREATE INDEX "Enrollment_ydoSourceEnrollmentId_idx"
  ON "Enrollment"("ydoSourceEnrollmentId");
CREATE UNIQUE INDEX "Enrollment_ydo_student_phase_key"
  ON "Enrollment"("ydoPeriodId", "schoolNumberOnList", "ydoPhase")
  WHERE "archivedAt" IS NULL AND "ydoPeriodId" IS NOT NULL;
