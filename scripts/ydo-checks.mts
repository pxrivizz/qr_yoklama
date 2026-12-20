/**
 * YDO uç durum kontrolleri (yalnızca yerel geliştirme veritabanı için).
 * Önce scripts/ydo-scenario.mts çalıştırılmış olmalıdır. Geçici oluşturduğu dersleri sonunda siler.
 *
 *   set -a; . ./.env; set +a; SCENARIO_TEACHER_EMAIL=hoca@ornek.edu.tr NODE_OPTIONS="--conditions=react-server" npx tsx scripts/ydo-checks.mts
 */
import { prisma } from "@/lib/db";
import { createTeacherCourse } from "@/lib/courses/service";
import { createCourseSchema } from "@/lib/courses/schema";
import { createManualAttendanceSession } from "@/lib/attendance/session-service";
import { getCourseAttendanceReport } from "@/lib/attendance/report-service";
import { buildAttendanceWorkbook } from "@/lib/attendance/attendance-export";
import { getCourseStudents, previewEnrollments } from "@/lib/enrollments/service";
import { getTeacherDashboardData } from "@/lib/dashboard/service";
import { listStudentCourses, matchStudentEnrollments } from "@/lib/students/service";
import { getStudentCourseAttendanceDetail } from "@/lib/students/attendance-service";
import { getYdoActivePeriod, updateYdoAbsence, ydoCourseDates, ydoCourseRange } from "@/lib/ydo/service";
import { ydoBlockRange } from "@/lib/ydo/absence";
import { normalizePersonName } from "@/lib/students/name";
import { sessionDateKey } from "@/lib/attendance/slot";

const TEACHER_EMAIL = process.env.SCENARIO_TEACHER_EMAIL;
if (!TEACHER_EMAIL) throw new Error("SCENARIO_TEACHER_EMAIL ile hoca hesabını verin.");
const CODE = "YDO-SNR";
const ctx = { ipAddress: "127.0.0.1", userAgent: "ydo-checks-script" };

let passed = 0;
const failures: string[] = [];
function check(label: string, ok: boolean, detail = "") {
  if (ok) passed += 1;
  else failures.push(`${label}${detail ? ` → ${detail}` : ""}`);
  console.log(`${ok ? "✓" : "✗"} ${label}${!ok && detail ? ` (${detail})` : ""}`);
}
async function expectError(label: string, code: string, run: () => Promise<unknown>) {
  try {
    await run();
    check(label, false, "hata bekleniyordu, işlem başarılı oldu");
  } catch (error) {
    const got = (error as { code?: string }).code;
    check(label, got === code, `beklenen ${code}, gelen ${got ?? String(error)}`);
  }
}
const row = (name: string, number: string) => ({
  rowNumber: 2,
  fullName: name,
  normalizedName: normalizePersonName(name),
  schoolNumber: number,
  isMandatory: true,
  errors: [],
});

async function main() {
  const teacher = await prisma.user.findUniqueOrThrow({ where: { email: TEACHER_EMAIL }, select: { id: true } });
  const period = await prisma.academicPeriod.findFirstOrThrow({ where: { isActive: true } });
  const courses = await prisma.course.findMany({
    where: { teacherId: teacher.id, code: CODE, academicPeriodId: period.id, archivedAt: null },
    select: { id: true, branchCode: true },
  });
  const id = (branch: string) => {
    const course = courses.find((c) => c.branchCode === branch);
    if (!course) throw new Error(`Şube ${branch} yok; önce ydo-scenario.mts çalıştırın.`);
    return course.id;
  };
  const [A, C, D] = [id("A"), id("C"), id("D")];
  const enrollmentId = async (courseId: string, number: string) =>
    (await prisma.enrollment.findFirstOrThrow({ where: { courseId, schoolNumberOnList: number }, select: { id: true } })).id;
  const rosterRecords = async (courseId: string) =>
    (await prisma.enrollment.findMany({ where: { courseId, archivedAt: null }, select: { id: true } }))
      .map(({ id: enrollmentId }) => ({ enrollmentId, status: "PRESENT" as const }));

  console.log("\n— Form bilgisi (otomatik tarihler)");
  const info = getYdoActivePeriod(period)!;
  const r1 = ydoBlockRange(info, 1);
  const r2 = ydoBlockRange(info, 2);
  check("1. shuffle dönem başında (28.09)", sessionDateKey(r1.startsOn) === "2026-09-28", sessionDateKey(r1.startsOn));
  check("2. shuffle 8 hafta sonra (23.11)", sessionDateKey(r2.startsOn) === "2026-11-23", sessionDateKey(r2.startsOn));

  console.log("\n— Tarih sınırları");
  await expectError("1. shuffle dersine 2. shuffle tarihinde yoklama girilemez", "YDO_DATE_OUTSIDE_BLOCK", async () =>
    createManualAttendanceSession(teacher.id, A, { sessionDate: "2026-11-24", lessonPeriod: 1, records: await rosterRecords(A) }, ctx));
  await expectError("2. shuffle dersine 1. shuffle tarihinde yoklama girilemez", "YDO_DATE_OUTSIDE_BLOCK", async () =>
    createManualAttendanceSession(teacher.id, C, { sessionDate: "2026-11-20", lessonPeriod: 1, records: await rosterRecords(C) }, ctx));
  await expectError("Hafta sonu için hazırlık yoklaması girilemez", "NO_LESSONS_ON_SELECTED_DAY", async () =>
    createManualAttendanceSession(teacher.id, C, { sessionDate: "2026-12-19", lessonPeriod: 1, records: await rosterRecords(C) }, ctx));

  console.log("\n— Excel aktarım önizlemesi");
  const dupe = await previewEnrollments(teacher.id, D, [row("Burak Demir", "261601005")]);
  check("2. shuffle'da başka şubede kayıtlı öğrenci reddedilir", dupe.rows[0].action === "ERROR" && dupe.rows[0].errors.some((e) => e.includes("başka bir YDO")), JSON.stringify(dupe.rows[0].errors));
  const back = await previewEnrollments(teacher.id, D, [row("Ayşe Çelik", "261601006")]);
  check("1. shuffle'dan dönen öğrenci 16 saatle gelir (Şube A)", back.rows[0].action === "CREATE" && back.rows[0].transfer?.hours === 16 && back.rows[0].transfer?.branch === "A" && back.rows[0].transfer?.fromPhase === 1, JSON.stringify(back.rows[0].transfer));
  const backwards = await previewEnrollments(teacher.id, A, [row("Burak Demir", "261601005")]);
  check("2. shuffle'daki öğrenci 1. shuffle listesine eklenemez", backwards.rows[0].action === "ERROR", JSON.stringify(backwards.rows[0].errors));
  const fresh = await previewEnrollments(teacher.id, D, [row("Yeni Öğrenci", "261609999")]);
  check("Sistemde olmayan öğrenci devretmeden gelir", fresh.rows[0].action === "CREATE" && fresh.rows[0].transfer?.hours == null, JSON.stringify(fresh.rows[0].transfer));

  console.log("\n— Yeni şube açma");
  const base = {
    name: "Senaryo Hazırlık İngilizce", code: CODE, schoolLat: 37.1614, schoolLng: 28.3767, allowedRadiusMeters: 300,
    allowedIpRanges: [], weeklySessionCount: 20, totalWeeks: 8, attendanceMode: "PREPARATORY",
    preparatoryDayPlans: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, lessonCount: 4 })), mandatoryAlertLimit: 50,
  };
  const temp: string[] = [];
  try {
    const E = await createTeacherCourse(teacher.id, createCourseSchema.parse({ ...base, branchCode: "E", ydo: { phase: 2 } }), ctx, [row("Ayşe Çelik", "261601006")]);
    temp.push(E.id);
    const eCourse = await prisma.course.findUniqueOrThrow({ where: { id: E.id }, select: { ...ydoCourseDates, totalWeeks: true } });
    const e = { ...ydoCourseRange(eCourse), totalWeeks: eCourse.totalWeeks };
    check("Yeni 2. shuffle şubesi dönemden hesaplanan tarihi kullanır (23.11)", sessionDateKey(e.ydoStartsOn!) === "2026-11-23", sessionDateKey(e.ydoStartsOn!));
    check("2. shuffle dönem sonuna kadar sürer", sessionDateKey(e.ydoEndsOn!) === "2027-02-06", sessionDateKey(e.ydoEndsOn!));
    check("2. shuffle planı 11 hafta", e.totalWeeks === 11, String(e.totalWeeks));
    const eRoster = await getCourseStudents(teacher.id, E.id);
    check("Dönen öğrencinin devreden saati 16", eRoster.students[0]?.stats.ydo?.carried === 16, JSON.stringify(eRoster.students[0]?.stats.ydo));

    const F = await createTeacherCourse(teacher.id, createCourseSchema.parse({ ...base, branchCode: "F", ydo: { phase: 1 } }), ctx);
    temp.push(F.id);
    const f = ydoCourseRange(await prisma.course.findUniqueOrThrow({ where: { id: F.id }, select: ydoCourseDates }))!;
    check("Geç açılan 1. shuffle şubesi 2. shuffle başlayınca kapanır", sessionDateKey(f.ydoStartsOn!) === "2026-09-28" && sessionDateKey(f.ydoEndsOn!) === "2026-11-23", `${sessionDateKey(f.ydoStartsOn!)} → ${sessionDateKey(f.ydoEndsOn!)}`);
  } finally {
    for (const courseId of temp) {
      await prisma.attendanceSession.deleteMany({ where: { courseId } });
      await prisma.enrollment.deleteMany({ where: { courseId } });
      await prisma.course.delete({ where: { id: courseId } });
    }
  }

  console.log("\n— Hoca devamsızlık düzeltmesi");
  const can = await enrollmentId(D, "261601007");
  const corrected = await updateYdoAbsence(teacher.id, D, can, { localHours: 2, reason: "Test: 2 saat yanlış girilmiş." }, ctx);
  check("Bu shuffle'daki saat 4 → 2 düzeltilir (toplam 47)", corrected.local === 2 && corrected.total === 47, JSON.stringify(corrected));
  const restored = await updateYdoAbsence(teacher.id, D, can, { localHours: 4, reason: "Test: geri alındı." }, ctx);
  check("Düzeltme geri alınır (toplam 49)", restored.total === 49, JSON.stringify(restored));
  const irem = await enrollmentId(C, "261601013");
  const reset = await updateYdoAbsence(teacher.id, C, irem, { carriedHours: null, reason: "Test: rapor düzeltmesi kaldırıldı." }, ctx);
  check("Devreden düzeltmesi kaldırılınca hesaplanan 12 saate döner", reset.carried === 12 && reset.total === 20, JSON.stringify(reset));
  await updateYdoAbsence(teacher.id, C, irem, { carriedHours: 4, reason: "Sağlık raporu: 1. listedeki 8 saat raporlu." }, ctx);
  const audits = await prisma.auditLog.count({ where: { action: "YDO_ABSENCE_CORRECTED", entityId: { in: [can, irem] } } });
  check("Her düzeltme denetim kaydına yazılır", audits >= 4, String(audits));

  console.log("\n— Rapor ve Excel");
  const report = await getCourseAttendanceReport(teacher.id, D);
  const weeks = [...new Set(report.sessions.map((s) => s.weekNumber))];
  check("Rapor 80 ders saati içerir", report.sessions.length === 80, String(report.sessions.length));
  check("Hafta numaraları H9–H12", weeks.join(",") === "9,10,11,12", weeks.join(","));
  const workbook = JSON.stringify(buildAttendanceWorkbook(report));
  check("Excel'de devreden ve bu shuffle sütunları var", workbook.includes("Devreden (saat)") && workbook.includes("Bu shuffle'daki (saat)"));

  console.log("\n— Hoca paneli");
  const dashboard = await getTeacherDashboardData(teacher.id, new Date("2026-12-20T09:00:00+03:00"), period.id);
  const risk = dashboard.atRiskStudents.map((s) => `${s.fullName}:${s.branchCode}:${s.absentCount}`);
  check("Dikkat kartı: Oğuz, Elif, Can (yalnız aktif şube D)", risk.join("|") === "Oğuz Aslan:D:60|Elif Kaya:D:52|Can Öztürk:D:49", risk.join(" | "));
  check("Bitmiş 1. shuffle şubeleri panelde uyarı üretmez", !dashboard.atRiskStudents.some((s) => s.branchCode === "A" || s.branchCode === "B"));

  console.log("\n— Öğrenci tarafı");
  const student = await prisma.user.upsert({
    where: { email: "ydo-senaryo-ogrenci@example.test" },
    create: { email: "ydo-senaryo-ogrenci@example.test", name: "Can Öztürk", normalizedName: normalizePersonName("Can Öztürk"), roles: ["STUDENT"] },
    update: {},
    select: { id: true },
  });
  await matchStudentEnrollments(student.id, "261601007", ctx);
  const matched = await prisma.enrollment.count({ where: { matchedUserId: student.id, course: { code: CODE } } });
  check("Öğrenci hesabı iki shuffle kaydıyla da eşleşir", matched === 2, String(matched));
  const list = await listStudentCourses(student.id);
  const mine = list.filter((item) => item.course.code === CODE);
  check("Öğrenci ana sayfasında yalnız güncel şube (D) görünür", mine.length === 1 && mine[0].course.id === D, mine.map((m) => m.course.id).join(","));
  check("Öğrenci ana sayfası: 49/50, son 1 hak", mine[0]?.absentCount === 49 && mine[0]?.isNearLimit === true, JSON.stringify({ a: mine[0]?.absentCount, near: mine[0]?.isNearLimit }));
  const detail = await getStudentCourseAttendanceDetail(student.id, D);
  check("Ders detayı: 45 devreden + 4 = 49", detail.summary.ydo?.carried === 45 && detail.summary.ydo?.local === 4 && detail.summary.ydo?.total === 49, JSON.stringify(detail.summary.ydo));

  console.log(`\n${passed} kontrol geçti, ${failures.length} başarısız.`);
  failures.forEach((failure) => console.log(`  ✗ ${failure}`));
  process.exitCode = failures.length ? 1 : 0;
}

await main().finally(() => prisma.$disconnect());
