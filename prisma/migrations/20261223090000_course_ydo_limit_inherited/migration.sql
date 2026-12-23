-- Yıllık hak her shuffle'da görünür. true: hoca sistemden gelen değere dokunmadı; öğrencinin
-- önceki shuffle'dan gelen kendi hakkı önceliklidir, dersin hakkı yalnız hakkı olmayanlara uygulanır.
ALTER TABLE "Course" ADD COLUMN "ydoLimitInherited" BOOLEAN NOT NULL DEFAULT false;
