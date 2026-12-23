import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { normalizePersonName } from "@/lib/students/name";

export const STUDENT_DIRECTORY_PAGE_SIZE = 50;

export type StudentAccountFilter = "all" | "with-account" | "without-account";

type DirectoryRow = {
  schoolNumber: string | null;
  listName: string | null;
  userId: string | null;
  accountName: string | null;
  email: string | null;
};

/**
 * Ders listelerindeki öğrencilerle öğrenci hesaplarını okul numarasında birleştirir. Böylece hesabı
 * olmayan liste öğrencileri de, hiçbir derse kayıtlı olmayan hesaplar da görünür.
 */
export async function listStudentDirectory({
  query = "",
  account = "all",
  page = 1,
}: {
  query?: string;
  account?: StudentAccountFilter;
  page?: number;
}) {
  const directory = Prisma.sql`
    WITH listed AS (
      SELECT "schoolNumberOnList" AS number,
        (array_agg("fullNameOnList" ORDER BY "createdAt" DESC))[1] AS name,
        string_agg(DISTINCT "normalizedNameOnList", '|') AS search
      FROM "Enrollment"
      WHERE "archivedAt" IS NULL
      GROUP BY "schoolNumberOnList"
    ), accounts AS (
      SELECT id, name, "normalizedName", email, "schoolNumber" AS number
      FROM "User"
      WHERE 'STUDENT'::"UserRole" = ANY(roles)
    ), directory AS (
      SELECT COALESCE(l.number, a.number) AS "schoolNumber",
        l.name AS "listName",
        a.id AS "userId",
        a.name AS "accountName",
        a.email,
        COALESCE(l.search, '') || '|' || COALESCE(a."normalizedName", '') AS search
      FROM listed l
      FULL OUTER JOIN accounts a ON a.number = l.number
    )`;

  const conditions: Prisma.Sql[] = [];
  const text = query.trim();
  if (text) {
    // Ad kelimeleri sırasız aranır; numara ve e-posta yazıldığı gibi.
    const nameWords = normalizePersonName(text).split(" ").filter(Boolean);
    const nameMatch = nameWords.length
      ? Prisma.join(nameWords.map((word) => Prisma.sql`strpos(search, ${word}) > 0`), " AND ")
      : Prisma.sql`FALSE`;
    conditions.push(Prisma.sql`(
      (${nameMatch})
      OR strpos(lower("schoolNumber"), lower(${text})) > 0
      OR strpos(lower(email), lower(${text})) > 0
    )`);
  }
  if (account === "with-account") conditions.push(Prisma.sql`"userId" IS NOT NULL`);
  if (account === "without-account") conditions.push(Prisma.sql`"userId" IS NULL`);
  const where = conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;

  const [{ total }] = await prisma.$queryRaw<[{ total: number }]>`
    ${directory} SELECT count(*)::int AS total FROM directory ${where}`;
  const pageCount = Math.max(1, Math.ceil(total / STUDENT_DIRECTORY_PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, page), pageCount);

  const rows = await prisma.$queryRaw<DirectoryRow[]>`
    ${directory}
    SELECT "schoolNumber", "listName", "userId", "accountName", email
    FROM directory ${where}
    ORDER BY NULLIF(ltrim(search, '|'), '') NULLS LAST, "schoolNumber", "userId"
    LIMIT ${STUDENT_DIRECTORY_PAGE_SIZE} OFFSET ${(currentPage - 1) * STUDENT_DIRECTORY_PAGE_SIZE}`;

  const numbers = rows.flatMap((row) => (row.schoolNumber ? [row.schoolNumber] : []));
  const enrollments = await prisma.enrollment.findMany({
    where: { schoolNumberOnList: { in: numbers }, archivedAt: null, course: { archivedAt: null } },
    orderBy: [{ course: { code: "asc" } }, { ydoPhase: "asc" }],
    select: {
      id: true,
      schoolNumberOnList: true,
      isMandatory: true,
      matchedUserId: true,
      course: {
        select: {
          code: true,
          name: true,
          branchCode: true,
          ydoPhase: true,
          teacher: { select: { name: true, email: true } },
        },
      },
    },
  });

  return {
    total,
    page: currentPage,
    pageCount,
    students: rows.map((row) => {
      const courses = enrollments.filter((item) => item.schoolNumberOnList === row.schoolNumber);
      return {
        ...row,
        courses,
        /** Hesap var ama ders kaydına bağlanmamış: çoğunlukla ad uyuşmazlığı. */
        hasUnmatchedCourse: Boolean(row.userId) && courses.some((item) => item.matchedUserId !== row.userId),
      };
    }),
  };
}
