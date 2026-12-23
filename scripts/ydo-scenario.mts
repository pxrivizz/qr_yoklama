/**
 * YDO yıllık 4 shuffle senaryosu (yalnızca yerel geliştirme veritabanı için).
 *
 * 15 öğrencilik gerçekçi bir hazırlık yılı kurar:
 *  - 0. Shuffle (Yıl Başlangıcı) 28.09'da başlar; yıllık devamsızlık hakkı 50 saat girilir, sonrakilerde dolu gelir.
 *  - 1., 2. ve 3. Shuffle'da öğrenciler her seferinde iki yeni şubeye karışır; günde 4 saat, 29 Ekim tatil.
 *  - Devamsızlık zincir boyunca birikir; her shuffle'da "bu shuffle" ve "yıllık toplam / hak" görünür.
 *  - Ayşe Çelik 2. Shuffle'dan sonra ayrılır.
 *  - Arda Güneş 2. Shuffle'da yıl ortasında gelir: önceki kaydı yoktur, yıllık hakkı (40 saat) elle girilir.
 *  - İrem Polat'ın 1. Shuffle'a devreden saati sağlık raporu nedeniyle hoca düzeltmesiyle düşürülür.
 * Uygulamanın gerçek servis fonksiyonlarını kullanır ve sonunda beklenen değerleri doğrular.
 *
 * Çalıştırma:
 *   set -a; . ./.env; set +a; SCENARIO_TEACHER_EMAIL=hoca@ornek.edu.tr NODE_OPTIONS="--conditions=react-server" npx tsx scripts/ydo-scenario.mts
 * Yeniden çalıştırıldığında önceki senaryo derslerini silip baştan kurar.
 */
import { prisma } from "@/lib/db";
import { createTeacherCourse } from "@/lib/courses/service";
import { createCourseSchema } from "@/lib/courses/schema";
import { createManualAttendanceSession } from "@/lib/attendance/session-service";
import { getCourseStudents } from "@/lib/enrollments/service";
import { updateYdoAbsence } from "@/lib/ydo/service";
import { normalizePersonName } from "@/lib/students/name";
import type { ParsedEnrollmentRow } from "@/lib/enrollments/excel-parser";

const TEACHER_EMAIL = process.env.SCENARIO_TEACHER_EMAIL;
if (!TEACHER_EMAIL) throw new Error("SCENARIO_TEACHER_EMAIL ile senaryonun kurulacağı hoca hesabını verin.");
const CODE = "YDO-SNR";
const LIMIT = 50;
const NEWCOMER_LIMIT = 40;
const LESSONS_PER_DAY = 4;
const HOLIDAYS = new Set(["2026-10-29"]);
const PHASE_STARTS = ["2026-09-28", "2026-10-19", "2026-11-09", "2026-11-30"] as const;
const ctx = { ipAddress: "127.0.0.1", userAgent: "ydo-scenario-script" };

type Phase = 0 | 1 | 2 | 3;
type Student = {
  name: string;
  number: string;
  /** Her shuffle'daki şube ("A"/"B"); null: o shuffle'da listede yok. */
  branches: [("A" | "B" | null), ("A" | "B" | null), ("A" | "B" | null), ("A" | "B" | null)];
  /** Her shuffle'da devamsız olduğu saat. */
  abs: [number, number, number, number];
  /** 1. Shuffle'da hoca düzeltmesiyle devreden saat. */
  carriedOverride?: number;
};

const s = (name: string, number: string, branches: Student["branches"], abs: Student["abs"], extra: Partial<Student> = {}): Student =>
  ({ name, number, branches, abs, ...extra });

const students: Student[] = [
  s("Yusuf Tekin", "261601004", ["A", "A", "B", "A"], [4, 4, 4, 4]),
  s("Zeynep Arslan", "261601001", ["A", "B", "A", "B"], [0, 0, 0, 0]),
  s("Mehmet Yıldız", "261601002", ["A", "A", "A", "B"], [8, 8, 8, 4]),
  s("Elif Kaya", "261601003", ["A", "B", "B", "A"], [12, 12, 16, 8]),
  s("Burak Demir", "261601005", ["A", "A", "B", "B"], [4, 0, 4, 0]),
  s("Ayşe Çelik", "261601006", ["A", "B", "A", null], [8, 4, 4, 0]),
  s("Can Öztürk", "261601007", ["A", "A", "A", "A"], [16, 12, 12, 9]),
  s("Selin Aydın", "261601008", ["A", "B", "B", "B"], [0, 4, 0, 0]),
  s("Emre Şahin", "261601009", ["B", "A", "A", "A"], [8, 4, 8, 4]),
  s("Deniz Koç", "261601010", ["B", "B", "B", "A"], [8, 8, 8, 8]),
  s("Merve Kurt", "261601011", ["B", "A", "B", "B"], [0, 0, 4, 0]),
  s("Oğuz Aslan", "261601012", ["B", "B", "A", "A"], [20, 16, 12, 8]),
  s("İrem Polat", "261601013", ["B", "A", "B", "B"], [12, 4, 4, 0], { carriedOverride: 4 }),
  s("Kaan Erdoğan", "261601014", ["B", "B", "A", "A"], [4, 8, 4, 4]),
  s("Ece Yılmaz", "261601015", ["B", "A", "B", "A"], [4, 0, 0, 4]),
  s("Arda Güneş", "261601016", [null, null, "A", "B"], [0, 0, 4, 4]),
];
const NEWCOMER = "261601016";

function addDays(key: string, days: number) {
  const date = new Date(`${key}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Ders verilen (hafta içi, tatil olmayan) günler; [from, before). */
function teachingDays(from: string, before: string) {
  const days: string[] = [];
  for (let day = from; day < before; day = addDays(day, 1)) {
    const weekday = new Date(`${day}T00:00:00.000Z`).getUTCDay();
    if (weekday >= 1 && weekday <= 5 && !HOLIDAYS.has(day)) days.push(day);
  }
  return days;
}

/** Devamsızlık saatlerini dönem boyunca dağıtır: önce tam günler, kalan saatler ayrı günlerin ilk derslerine. */
function absentSlots(student: Student, abs: number, days: string[]) {
  const slots = new Set<string>();
  if (abs === 0) return slots;
  const seed = [...student.number].reduce((sum, ch) => sum * 31 + ch.charCodeAt(0), 7) >>> 0;
  const fullDays = Math.floor(abs / LESSONS_PER_DAY);
  const extra = abs % LESSONS_PER_DAY;
  const order = days.map((day, index) => ({ day, key: (seed * (index + 13)) % 9973 })).sort((a, b) => a.key - b.key);
  order.slice(0, fullDays).forEach(({ day }) => {
    for (let period = 1; period <= LESSONS_PER_DAY; period += 1) slots.add(`${day}:${period}`);
  });
  order.slice(fullDays, fullDays + extra).forEach(({ day }) => slots.add(`${day}:1`));
  return slots;
}

function rows(list: Student[]): ParsedEnrollmentRow[] {
  return list.map((student, index) => ({
    rowNumber: index + 2,
    fullName: student.name,
    normalizedName: normalizePersonName(student.name),
    schoolNumber: student.number,
    isMandatory: true,
    errors: [],
  }));
}

async function createBranch(teacherId: string, branch: string, phase: Phase, list: Student[]) {
  const input = createCourseSchema.parse({
    name: "Senaryo Hazırlık İngilizce",
    code: CODE,
    branchCode: `${phase}${branch}`,
    schoolLat: 37.1614,
    schoolLng: 28.3767,
    allowedRadiusMeters: 300,
    allowedIpRanges: [],
    weeklySessionCount: LESSONS_PER_DAY * 5,
    totalWeeks: 8,
    attendanceMode: "PREPARATORY",
    preparatoryDayPlans: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, lessonCount: LESSONS_PER_DAY })),
    // 1.–3. Shuffle'da yıllık hak sistemden dolu gelir; hoca dokunmaz.
    mandatoryAlertLimit: LIMIT,
    ydoLimitInherited: phase !== 0,
    ydo: { phase },
  });
  const course = await createTeacherCourse(teacherId, input, ctx, rows(list));
  return course.id;
}

async function recordAttendance(
  teacherId: string,
  courseId: string,
  list: Student[],
  abs: (student: Student) => number,
  days: string[],
) {
  const enrollments = await prisma.enrollment.findMany({
    where: { courseId, archivedAt: null },
    select: { id: true, schoolNumberOnList: true },
  });
  const byNumber = new Map(enrollments.map((row) => [row.schoolNumberOnList, row.id]));
  const absences = new Map(list.map((student) => [student.number, absentSlots(student, abs(student), days)]));

  for (const day of days) {
    for (let lessonPeriod = 1; lessonPeriod <= LESSONS_PER_DAY; lessonPeriod += 1) {
      await createManualAttendanceSession(
        teacherId,
        courseId,
        {
          sessionDate: day,
          lessonPeriod,
          records: list.map((student) => ({
            enrollmentId: byNumber.get(student.number)!,
            status: absences.get(student.number)!.has(`${day}:${lessonPeriod}`) ? "ABSENT" : "PRESENT",
          })),
        },
        ctx,
      );
    }
  }
}

async function main() {
  const teacher = await prisma.user.findUniqueOrThrow({ where: { email: TEACHER_EMAIL }, select: { id: true } });
  const today = new Date().toISOString().slice(0, 10);

  // Önceki senaryo derslerini temizle (sonraki shuffle kayıtları öncekilere bağlı olduğu için önce onlar).
  const old = await prisma.course.findMany({
    where: { teacherId: teacher.id, code: CODE },
    select: { id: true },
    orderBy: [{ ydoPhase: "desc" }, { createdAt: "desc" }],
  });
  for (const course of old) {
    await prisma.attendanceSession.deleteMany({ where: { courseId: course.id } });
    await prisma.enrollment.deleteMany({ where: { courseId: course.id } });
    await prisma.course.delete({ where: { id: course.id } });
  }
  if (old.length) console.log(`Önceki senaryodan ${old.length} ders silindi.`);

  const courses: Record<Phase, Record<"A" | "B", string>> = {} as never;
  for (const phase of [0, 1, 2, 3] as const) {
    const end = phase === 3 ? today : PHASE_STARTS[phase + 1];
    const days = teachingDays(PHASE_STARTS[phase], end);
    const byBranch = {
      A: students.filter((student) => student.branches[phase] === "A"),
      B: students.filter((student) => student.branches[phase] === "B"),
    };
    courses[phase] = {
      A: await createBranch(teacher.id, "A", phase, byBranch.A),
      B: await createBranch(teacher.id, "B", phase, byBranch.B),
    };

    if (phase === 1) {
      // Hoca düzeltmesi: 0. Shuffle'daki raporlu saatler devreden saatten düşülür.
      for (const student of students.filter((item) => item.carriedOverride !== undefined)) {
        const courseId = courses[1][student.branches[1]!];
        const enrollment = await prisma.enrollment.findFirstOrThrow({
          where: { courseId, schoolNumberOnList: student.number },
          select: { id: true },
        });
        await updateYdoAbsence(teacher.id, courseId, enrollment.id, {
          carriedHours: student.carriedOverride,
          reason: "Sağlık raporu: 0. Shuffle'daki 8 saat raporlu.",
        }, ctx);
      }
    }
    if (phase === 2) {
      // Yıl ortasında gelen öğrencinin önceki kaydı yok: yıllık hakkı elle girilir.
      const newcomer = students.find((student) => student.number === NEWCOMER)!;
      const courseId = courses[2][newcomer.branches[2]!];
      const enrollment = await prisma.enrollment.findFirstOrThrow({
        where: { courseId, schoolNumberOnList: NEWCOMER },
        select: { id: true },
      });
      await updateYdoAbsence(teacher.id, courseId, enrollment.id, {
        yearlyLimit: NEWCOMER_LIMIT,
        reason: "Yıl ortasında gelen öğrenci: yıllık hak yönetmeliğe göre girildi.",
      }, ctx);
    }

    await recordAttendance(teacher.id, courses[phase].A, byBranch.A, (student) => student.abs[phase], days);
    await recordAttendance(teacher.id, courses[phase].B, byBranch.B, (student) => student.abs[phase], days);
    console.log(`${phase}. Shuffle: ${days.length} gün × ${LESSONS_PER_DAY} saat, şube A ${byBranch.A.length} / B ${byBranch.B.length} öğrenci`);
  }

  // Doğrulama: 3. Shuffle'daki hoca ekranında bu shuffle, yıllık toplam ve hak beklenenle aynı mı?
  let failures = 0;
  const table: Record<string, unknown>[] = [];
  for (const branch of ["A", "B"] as const) {
    const roster = await getCourseStudents(teacher.id, courses[3][branch]);
    for (const student of roster.students) {
      const plan = students.find((item) => item.number === student.schoolNumber)!;
      const earlier = plan.abs.slice(0, 3).reduce((sum, hours, phase) =>
        sum + (phase === 0 && plan.carriedOverride !== undefined ? 0 : hours), 0);
      const want = {
        carried: earlier + (plan.carriedOverride ?? 0),
        local: plan.abs[3],
        limit: plan.number === NEWCOMER ? NEWCOMER_LIMIT : LIMIT,
      };
      // İrem'in düzeltmesi 0. Shuffle'ın yerine geçer: devreden = düzeltme + 1. ve 2. Shuffle.
      const got = student.stats.ydo!;
      const ok =
        got.carried === want.carried &&
        got.local === want.local &&
        got.total === want.carried + want.local &&
        got.yearlyLimit === want.limit &&
        got.remaining === Math.max(0, want.limit - got.total);
      if (!ok) failures += 1;
      table.push({
        şube: `3${branch}`,
        öğrenci: student.fullName,
        devreden: got.carried,
        "bu shuffle": got.local,
        "yıllık toplam": got.total,
        hak: got.yearlyLimit,
        kalan: got.remaining,
        durum: student.stats.isFailed ? "KALDI" : student.stats.isNearLimit ? "SON 1 HAK" : "",
        kontrol: ok ? "✓" : `✗ beklenen ${want.carried}+${want.local}/${want.limit}`,
      });
    }
  }
  console.table(table);
  console.log(failures ? `${failures} öğrencide uyuşmazlık var.` : "Tüm yıllık devamsızlık toplamları ve haklar beklenenle aynı.");
  process.exitCode = failures ? 1 : 0;
}

await main().finally(() => prisma.$disconnect());
