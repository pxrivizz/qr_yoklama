CREATE TABLE "AcademicPeriod" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcademicPeriod_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AcademicPeriod_name_key" ON "AcademicPeriod"("name");
CREATE INDEX "AcademicPeriod_isActive_idx" ON "AcademicPeriod"("isActive");
CREATE UNIQUE INDEX "AcademicPeriod_single_active_key" ON "AcademicPeriod"("isActive") WHERE "isActive" = true;

ALTER TABLE "Course" ADD COLUMN "academicPeriodId" TEXT;
CREATE INDEX "Course_academicPeriodId_idx" ON "Course"("academicPeriodId");

INSERT INTO "AcademicPeriod" ("id", "name", "startsOn", "endsOn", "isActive", "updatedAt")
VALUES ('default-academic-period', 'Mevcut dönem', DATE '2026-09-01', DATE '2027-08-31', true, CURRENT_TIMESTAMP);

UPDATE "Course" SET "academicPeriodId" = 'default-academic-period' WHERE "academicPeriodId" IS NULL;

ALTER TABLE "Course"
ADD CONSTRAINT "Course_academicPeriodId_fkey"
FOREIGN KEY ("academicPeriodId") REFERENCES "AcademicPeriod"("id") ON DELETE SET NULL ON UPDATE CASCADE;
