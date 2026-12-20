-- Her dönemde 2 shuffle listesi: 1 = okul başındaki ilk liste, 2 = 8 hafta sonraki liste.
-- 3. listeye ait kayıt varsa geçiş durur; önce elle taşınmalıdır.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Course" WHERE "ydoPhase" = 3)
     OR EXISTS (SELECT 1 FROM "Enrollment" WHERE "ydoPhase" = 3) THEN
    RAISE EXCEPTION 'ydoPhase = 3 olan YDO kayıtları var; 2 shuffle modeline geçmeden önce bunları taşıyın.';
  END IF;
END $$;

ALTER TABLE "Course" DROP CONSTRAINT "Course_ydo_block_check";
ALTER TABLE "Course"
  ADD CONSTRAINT "Course_ydo_block_check" CHECK (
    ("ydoPhase" IS NULL AND "ydoStartsOn" IS NULL AND "ydoEndsOn" IS NULL)
    OR (
      "attendanceMode" = 'PREPARATORY'
      AND "academicPeriodId" IS NOT NULL
      AND "ydoPhase" IN (1, 2)
      AND "ydoStartsOn" IS NOT NULL
      AND ("ydoEndsOn" IS NULL OR "ydoEndsOn" > "ydoStartsOn")
    )
  );

ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_ydo_transfer_check";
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
      AND "ydoPhase" IN (1, 2)
      AND ("ydoCarriedHours" IS NULL OR "ydoCarriedHours" >= 0)
      AND ("ydoCarriedOverride" IS NULL OR "ydoCarriedOverride" >= 0)
    )
  );

-- Son shuffle (2.) artık dönem sonuna kadar geçerli; mevcut 2. listeleri dönem bitişine uzat.
UPDATE "Course" c
SET "ydoEndsOn" = p."endsOn" + 1
FROM "AcademicPeriod" p
WHERE c."academicPeriodId" = p."id"
  AND c."ydoPhase" = 2
  AND c."ydoStartsOn" >= p."startsOn"
  AND c."ydoStartsOn" <= p."endsOn"
  AND (c."ydoEndsOn" IS NULL OR c."ydoEndsOn" < p."endsOn" + 1);
