-- Shuffle tarihleri artık derste saklanmaz; dönemden hesaplanır:
--   1. shuffle: dönem başı → dönem başı + 8 hafta
--   2. shuffle: dönem başı + 8 hafta → dönem sonu (dahil)
-- Kayıtlı tarihi bu hesaptan farklı olan arşivlenmemiş bir hazırlık dersi varsa geçiş durur,
-- çünkü sütunlar silinince o dersin tarih aralığı değişir. Önce dersi ya da dönemi düzeltin.
DO $$
DECLARE
  mismatched TEXT;
BEGIN
  SELECT string_agg(format('%s/%s (%s. shuffle: %s → %s)', c."code", c."branchCode", c."ydoPhase", c."ydoStartsOn", c."ydoEndsOn"), ', ')
  INTO mismatched
  FROM "Course" c
  JOIN "AcademicPeriod" p ON p."id" = c."academicPeriodId"
  WHERE c."ydoPhase" IS NOT NULL
    AND c."archivedAt" IS NULL
    AND (
      c."ydoStartsOn" IS DISTINCT FROM LEAST(p."startsOn" + 56 * (c."ydoPhase" - 1), p."endsOn" + 1)
      OR c."ydoEndsOn" IS DISTINCT FROM CASE
        WHEN c."ydoPhase" >= 2 THEN p."endsOn" + 1
        ELSE LEAST(p."startsOn" + 56 * c."ydoPhase", p."endsOn" + 1)
      END
    );

  IF mismatched IS NOT NULL THEN
    RAISE EXCEPTION 'Shuffle tarihi dönemle uyuşmayan hazırlık dersleri var: %', mismatched;
  END IF;
END $$;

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
