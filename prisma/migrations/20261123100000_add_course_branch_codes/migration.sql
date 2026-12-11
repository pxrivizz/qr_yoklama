BEGIN;

ALTER TABLE "Course" ADD COLUMN "branchCode" TEXT NOT NULL DEFAULT '';

UPDATE "Course"
SET "branchCode" = upper(substring("name" from ' - Şube ([[:alnum:]_-]{1,24})$'))
WHERE "name" ~ ' - Şube [[:alnum:]_-]{1,24}$';

DROP INDEX "Course_teacherId_code_key";
CREATE UNIQUE INDEX "Course_active_teacher_code_branch_key"
ON "Course"("teacherId", "code", "branchCode")
WHERE "archivedAt" IS NULL;

COMMIT;
