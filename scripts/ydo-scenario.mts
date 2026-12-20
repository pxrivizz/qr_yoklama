/**
 * YDO 2 shuffle senaryosu (yalnızca yerel geliştirme veritabanı için).
 *
 * Aktif dönemde (2026-2027 Güz) 15 öğrencilik gerçekçi bir hazırlık senaryosu kurar:
 *  - 1. shuffle (28.09 – 22.11): Şube A (8) + Şube B (7), günde 4 saat, 29 Ekim tatil.
 *  - 2. shuffle (23.11 – ): öğrenciler C ve D şubelerine karışır, 1 öğrenci ayrılır, 1 yeni öğrenci gelir.
 *  - Devamsızlık sınırı 50 saat; 1. listedeki saatler 2. listeye devreder.
 *  - İrem Polat için 1. listedeki 8 saatlik raporlu devamsızlık hoca düzeltmesiyle düşülür.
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
const LESSONS_PER_DAY = 4;
const HOLIDAYS = new Set(["2026-10-29"]);
const ctx = { ipAddress: "127.0.0.1", userAgent: "ydo-scenario-script" };

type Student = {
  name: string;
  number: string;
  p1: "A" | "B";
  p2: "C" | "D" | null;
  /** Devamsız olduğu saat sayısı (1. liste, 2. liste). */
  abs1: number;
  abs2: number;
  /** Hoca düzeltmesi sonrası devreden saat (raporlu devamsızlık düşülmesi). */
  carriedOverride?: number;
};

const students: Student[] = [
  { name: "Yusuf Tekin", number: "261601004", p1: "A", p2: "C", abs1: 12, abs2: 8 },
  { name: "Zeynep Arslan", number: "261601001", p1: "A", p2: "C", abs1: 0, abs2: 0 },
  { name: "Mehmet Yıldız", number: "261601002", p1: "A", p2: "D", abs1: 24, abs2: 16 },
  { name: "Elif Kaya", number: "261601003", p1: "A", p2: "D", abs1: 36, abs2: 16 },
  { name: "Burak Demir", number: "261601005", p1: "A", p2: "C", abs1: 8, abs2: 4 },
  { name: "Ayşe Çelik", number: "261601006", p1: "A", p2: null, abs1: 16, abs2: 0 },
  { name: "Can Öztürk", number: "261601007", p1: "A", p2: "D", abs1: 45, abs2: 4 },
  { name: "Selin Aydın", number: "261601008", p1: "A", p2: "C", abs1: 4, abs2: 0 },
  { name: "Emre Şahin", number: "261601009", p1: "B", p2: "C", abs1: 20, abs2: 12 },
  { name: "Deniz Koç", number: "261601010", p1: "B", p2: "D", abs1: 28, abs2: 20 },
  { name: "Merve Kurt", number: "261601011", p1: "B", p2: "C", abs1: 0, abs2: 4 },
  { name: "Oğuz Aslan", number: "261601012", p1: "B", p2: "D", abs1: 52, abs2: 8 },
  { name: "İrem Polat", number: "261601013", p1: "B", p2: "C", abs1: 12, abs2: 8, carriedOverride: 4 },
  { name: "Kaan Erdoğan", number: "261601014", p1: "B", p2: "D", abs1: 16, abs2: 8 },
  { name: "Ece Yılmaz", number: "261601015", p1: "B", p2: "D", abs1: 8, abs2: 0 },
];
const newcomer: Student = { name: "Arda Güneş", number: "261601016", p1: "A", p2: "D", abs1: 0, abs2: 4 };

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

async function createBranch(teacherId: string, branch: string, phase: 1 | 2, list: Student[]) {
  const input = createCourseSchema.parse({
    name: "Senaryo Hazırlık İngilizce",
    code: CODE,
    branchCode: branch,
    schoolLat: 37.1614,
    schoolLng: 28.3767,
    allowedRadiusMeters: 300,
    allowedIpRanges: [],
    weeklySessionCount: LESSONS_PER_DAY * 5,
    totalWeeks: 8,
    attendanceMode: "PREPARATORY",
    preparatoryDayPlans: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, lessonCount: LESSONS_PER_DAY })),
    mandatoryAlertLimit: LIMIT,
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
  const period = await prisma.academicPeriod.findFirstOrThrow({ where: { isActive: true } });
  const today = new Date().toISOString().slice(0, 10);

  // Önceki senaryo derslerini temizle (2. liste kayıtları 1. listeye bağlı olduğu için önce onlar).
  const old = await prisma.course.findMany({
    where: { teacherId: teacher.id, code: CODE, academicPeriodId: period.id },
    select: { id: true, ydoPhase: true },
    orderBy: { ydoPhase: "desc" },
  });
  for (const course of old) {
    // Yoklama oturumları silinince kayıtları da silinir; ardından öğrenci kayıtları ve ders.
    await prisma.attendanceSession.deleteMany({ where: { courseId: course.id } });
    await prisma.enrollment.deleteMany({ where: { courseId: course.id } });
    await prisma.course.delete({ where: { id: course.id } });
  }
  if (old.length) console.log(`Önceki senaryodan ${old.length} ders silindi.`);

  // 1. shuffle: okul başındaki ilk liste
  const p1Start = "2026-09-28";
  const p2Start = "2026-11-23";
  const p1Days = teachingDays(p1Start, p2Start);
  const p1 = { A: students.filter((s) => s.p1 === "A"), B: students.filter((s) => s.p1 === "B") };
  const courseA = await createBranch(teacher.id, "A", 1, p1.A);
  const courseB = await createBranch(teacher.id, "B", 1, p1.B);
  await recordAttendance(teacher.id, courseA, p1.A, (s) => s.abs1, p1Days);
  await recordAttendance(teacher.id, courseB, p1.B, (s) => s.abs1, p1Days);
  console.log(`1. shuffle: ${p1Days.length} gün × ${LESSONS_PER_DAY} saat = ${p1Days.length * LESSONS_PER_DAY} saat yoklama`);

  // 2. shuffle: 8 hafta sonra öğrenciler yeni şubelere karışır
  const p2Days = teachingDays(p2Start, today);
  const p2 = {
    C: students.filter((s) => s.p2 === "C"),
    D: [...students.filter((s) => s.p2 === "D"), newcomer],
  };
  const courseC = await createBranch(teacher.id, "C", 2, p2.C);
  const courseD = await createBranch(teacher.id, "D", 2, p2.D);
  await recordAttendance(teacher.id, courseC, p2.C, (s) => s.abs2, p2Days);
  await recordAttendance(teacher.id, courseD, p2.D, (s) => s.abs2, p2Days);
  console.log(`2. shuffle: ${p2Days.length} gün × ${LESSONS_PER_DAY} saat = ${p2Days.length * LESSONS_PER_DAY} saat yoklama`);

  // Hoca düzeltmesi: raporlu devamsızlık devreden saatten düşülür
  for (const student of students.filter((s) => s.carriedOverride !== undefined)) {
    const courseId = student.p2 === "C" ? courseC : courseD;
    const enrollment = await prisma.enrollment.findFirstOrThrow({
      where: { courseId, schoolNumberOnList: student.number },
      select: { id: true },
    });
    await updateYdoAbsence(
      teacher.id,
      courseId,
      enrollment.id,
      { carriedHours: student.carriedOverride, reason: "Sağlık raporu: 1. listedeki 8 saat raporlu." },
      ctx,
    );
  }

  // Doğrulama: hoca ekranındaki toplamlar beklenenle aynı mı?
  const expected = new Map(
    [...students, newcomer].map((s) => {
      const carried = s.carriedOverride ?? (s === newcomer ? 0 : s.abs1);
      return [s.number, { carried, local: s.abs2, total: carried + s.abs2 }];
    }),
  );
  let failures = 0;
  const table: Record<string, unknown>[] = [];
  for (const [branch, courseId] of [["C", courseC], ["D", courseD]] as const) {
    const roster = await getCourseStudents(teacher.id, courseId);
    for (const student of roster.students) {
      const number = student.schoolNumber;
      const want = expected.get(number)!;
      const got = student.stats.ydo!;
      const ok = got.carried === want.carried && got.local === want.local && got.total === want.total;
      if (!ok) failures += 1;
      const remaining = LIMIT - got.total;
      table.push({
        şube: branch,
        öğrenci: student.fullName,
        devreden: got.carried,
        "bu liste": got.local,
        toplam: got.total,
        durum: remaining <= 0 ? "KALDI" : remaining === 1 ? "SON 1 HAK" : remaining <= 10 ? "dikkat" : "",
        kontrol: ok ? "✓" : `✗ beklenen ${want.carried}+${want.local}`,
      });
    }
  }
  console.table(table);
  console.log(failures ? `${failures} öğrencide uyuşmazlık var.` : "Tüm devamsızlık toplamları beklenenle aynı.");
  process.exitCode = failures ? 1 : 0;
}

await main().finally(() => prisma.$disconnect());
