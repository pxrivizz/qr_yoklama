/**
 * YDO uç durum kontrolleri (yalnızca yerel geliştirme veritabanı için).
 * Önce scripts/ydo-scenario.mts çalıştırılmış olmalıdır. Geçici oluşturduğu dersleri sonunda siler.
 *
 *   set -a; . ./.env; set +a; SCENARIO_TEACHER_EMAIL=hoca@ornek.edu.tr NODE_OPTIONS="--conditions=react-server" npx tsx scripts/ydo-checks.mts
 */
import { prisma } from "@/lib/db";
import { createTeacherCourse, updateTeacherCourse } from "@/lib/courses/service";
import { createCourseSchema } from "@/lib/courses/schema";
import { createManualAttendanceSession } from "@/lib/attendance/session-service";
import { getCourseAttendanceReport } from "@/lib/attendance/report-service";
import { buildAttendanceWorkbook } from "@/lib/attendance/attendance-export";
import { getCourseStudents, importEnrollments, previewEnrollments } from "@/lib/enrollments/service";
import { getTeacherDashboardData } from "@/lib/dashboard/service";
import { listStudentCourses, matchStudentEnrollments } from "@/lib/students/service";
import { getStudentCourseAttendanceDetail } from "@/lib/students/attendance-service";
import { updateYdoAbsence } from "@/lib/ydo/service";
import { normalizePersonName } from "@/lib/students/name";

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
  const courses = await prisma.course.findMany({
    where: { teacherId: teacher.id, code: CODE, archivedAt: null },
    select: { id: true, branchCode: true, academicPeriodId: true },
  });
  const id = (branch: string) => {
    const course = courses.find((c) => c.branchCode === branch);
    if (!course) throw new Error(`Şube ${branch} yok; önce ydo-scenario.mts çalıştırın.`);
    return course.id;
  };
  const [S0A, S1A, S3A, S3B] = [id("0A"), id("1A"), id("3A"), id("3B")];
  const enrollmentId = async (courseId: string, number: string) =>
    (await prisma.enrollment.findFirstOrThrow({ where: { courseId, schoolNumberOnList: number }, select: { id: true } })).id;
  const rosterRecords = async (courseId: string) =>
    (await prisma.enrollment.findMany({ where: { courseId, archivedAt: null }, select: { id: true } }))
      .map(({ id: enrollmentId }) => ({ enrollmentId, status: "PRESENT" as const }));

  console.log("\n— Yıllık 4 shuffle, dönemsiz");
  check("Shuffle dersleri akademik döneme bağlı değil", courses.every((c) => c.academicPeriodId === null), JSON.stringify(courses.map((c) => c.academicPeriodId)));
  const phases = await prisma.course.findMany({ where: { id: { in: courses.map((c) => c.id) } }, select: { ydoPhase: true, mandatoryAlertLimit: true, ydoLimitInherited: true } });
  check("0., 1., 2. ve 3. Shuffle açılmış", [...new Set(phases.map((c) => c.ydoPhase))].sort().join(",") === "0,1,2,3");
  check("Yıllık hak her shuffle'da 50; 1.–3. Shuffle'da sistemden geldiği işaretli", phases.every((c) => c.mandatoryAlertLimit === 50 && c.ydoLimitInherited === (c.ydoPhase !== 0)), JSON.stringify(phases));
  const checkNames = await prisma.$queryRaw<{ def: string }[]>`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'Course_ydo_block_check'`;
  check("Veritabanı 0–3 shuffle numarasını kabul eder", checkNames[0]?.def.includes("0, 1, 2, 3") ?? false, checkNames[0]?.def);

  console.log("\n— Ders açma kuralları");
  const base = {
    name: "Kontrol Hazırlık İngilizce", code: "YDO-CHK", schoolLat: 37.1614, schoolLng: 28.3767, allowedRadiusMeters: 300,
    allowedIpRanges: [], weeklySessionCount: 20, totalWeeks: 8, attendanceMode: "PREPARATORY",
    preparatoryDayPlans: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, lessonCount: 4 })),
  };
  const parseIssue = (input: object) => {
    const parsed = createCourseSchema.safeParse(input);
    return parsed.success ? null : parsed.error.issues.map((issue) => issue.message).join(" ");
  };
  check("0. Shuffle yıllık hak olmadan açılamaz", (parseIssue({ ...base, branchCode: "X", mandatoryAlertLimit: null, ydo: { phase: 0 } }) ?? "").includes("Yıllık devamsızlık hakkını"));
  check("0. Shuffle'da 500 saate kadar hak girilebilir", parseIssue({ ...base, branchCode: "X", mandatoryAlertLimit: 500, ydo: { phase: 0 } }) === null);
  check("1. Shuffle'a hak girilebilir", parseIssue({ ...base, branchCode: "X", mandatoryAlertLimit: 50, ydo: { phase: 1 } }) === null);
  check("1. Shuffle yıllık hak olmadan açılamaz", (parseIssue({ ...base, branchCode: "X", mandatoryAlertLimit: null, ydo: { phase: 1 } }) ?? "").includes("Yıllık devamsızlık hakkını"));
  check("Normal derste sınır 100", (parseIssue({ ...base, attendanceMode: "STANDARD", preparatoryDayPlans: [], weeklySessionCount: 2, branchCode: "X", mandatoryAlertLimit: 150 }) ?? "").includes("1 ile 100"));

  const temp: string[] = [];
  const importRow = (name: string, number: string, rowNumber: number) => ({ ...row(name, number), rowNumber });
  try {
    // Önceki shuffle'ların hiçbirinde "YDO-CHK" listesi yok: 2. Shuffle doğrudan açılır.
    const list = [importRow("Kayıtsız Bir", "261609901", 2), importRow("Kayıtsız İki", "261609902", 3)];
    const second = await createTeacherCourse(teacher.id, createCourseSchema.parse({ ...base, branchCode: "X", mandatoryAlertLimit: 45, ydo: { phase: 2 } }), ctx, list, { "261609901": 12 });
    temp.push(second.id);
    const roster = async (courseId: string) =>
      new Map((await getCourseStudents(teacher.id, courseId)).students.map((s) => [s.schoolNumber, s.stats.ydo!]));
    const override = async (courseId: string, number: string) =>
      (await prisma.enrollment.findFirstOrThrow({ where: { courseId, schoolNumberOnList: number } })).ydoCarriedOverride;
    const two = await roster(second.id);
    check("2. Shuffle öncesi olmadan açılır; elle girilen 12 saat ve 45 hak geçerli", two.get("261609901")?.carried === 12 && two.get("261609901")?.yearlyLimit === 45, JSON.stringify(two.get("261609901")));
    check("Dokunulmayan kayıtsız öğrenci 0 saatle başlar", two.get("261609902")?.carried === 0 && (await override(second.id, "261609902")) === null);

    // 3. Shuffle: hak dokunulmadan (45), yeni öğrenci 45 alır; ikinci öğrencinin saati elle 7 yapılır.
    const third = await createTeacherCourse(teacher.id, createCourseSchema.parse({ ...base, branchCode: "X", mandatoryAlertLimit: 45, ydoLimitInherited: true, ydo: { phase: 3 } }), ctx,
      [...list, importRow("Kayıtsız Üç", "261609903", 4)], { "261609901": 12, "261609902": 7 });
    temp.push(third.id);
    check("Sistemle aynı değer elle girilmiş sayılmaz", (await override(third.id, "261609901")) === null);
    check("Değiştirilen devreden saat geçerli olur", (await roster(third.id)).get("261609902")?.carried === 7);
    const source = await enrollmentId(second.id, "261609901");
    await updateYdoAbsence(teacher.id, second.id, source, { carriedHours: 20, reason: "Test: kaynak düzeltmesi." }, ctx);
    const three = await roster(third.id);
    check("Dokunulmayan öğrenci önceki shuffle'daki düzeltmeyi izler (20)", three.get("261609901")?.carried === 20, JSON.stringify(three.get("261609901")));
    check("Kaydı olmayan öğrenci formdaki hakkı alır (45)", three.get("261609903")?.yearlyLimit === 45);

    // Aynı liste yeniden yüklenir.
    await importEnrollments(teacher.id, third.id, list, ctx);
    check("Yeniden yüklemede elle düzeltme korunur", (await override(third.id, "261609902")) === 7);
    await importEnrollments(teacher.id, third.id, list, ctx, { carriedEntries: { "261609902": null } });
    check("Sistem değerine dönülür", (await override(third.id, "261609902")) === null);
    await expectError("Listede olmayan öğrenciye saat girilemez", "YDO_CARRIED_UNKNOWN_STUDENT", () =>
      importEnrollments(teacher.id, third.id, list, ctx, { carriedEntries: { "1": 5 } }));

    await updateTeacherCourse(teacher.id, third.id, { mandatoryAlertLimit: 45, totalWeeks: 9 }, ctx);
    check("Hakka dokunmadan ders düzenlemek sistem hakkını korur", (await prisma.course.findUniqueOrThrow({ where: { id: third.id } })).ydoLimitInherited);
    await updateTeacherCourse(teacher.id, third.id, { mandatoryAlertLimit: 60 }, ctx);
    check("Hoca 3. Shuffle hakkını 60 yapınca herkese uygulanır, 2. Shuffle 45 kalır",
      [...(await roster(third.id)).values()].every((s) => s.yearlyLimit === 60) && [...(await roster(second.id)).values()].every((s) => s.yearlyLimit === 45));
  } finally {
    for (const courseId of temp.reverse()) {
      await prisma.enrollment.deleteMany({ where: { courseId } });
      await prisma.course.delete({ where: { id: courseId } });
    }
  }

  console.log("\n— Yoklama kuralları");
  await expectError("Hafta sonu için hazırlık yoklaması girilemez", "NO_LESSONS_ON_SELECTED_DAY", async () =>
    createManualAttendanceSession(teacher.id, S3A, { sessionDate: "2026-12-19", lessonPeriod: 1, records: await rosterRecords(S3A) }, ctx));

  console.log("\n— Excel aktarım önizlemesi");
  const dupe = await previewEnrollments(teacher.id, S3A, [row("Burak Demir", "261601005")]);
  check("3. Shuffle'da başka şubede kayıtlı öğrenci reddedilir", dupe.rows[0].action === "ERROR" && dupe.rows[0].errors.some((e) => e.includes("başka bir YDO")), JSON.stringify(dupe.rows[0].errors));
  const back = await previewEnrollments(teacher.id, S3B, [row("Ayşe Çelik", "261601006")]);
  check("2. Shuffle'dan sonra ayrılıp dönen öğrenci 16 saatle gelir (Şube 2A)", back.rows[0].action === "CREATE" && back.rows[0].transfer?.hours === 16 && back.rows[0].transfer?.branch === "2A" && back.rows[0].transfer?.fromPhase === 2, JSON.stringify(back.rows[0].transfer));
  // Zeynep 1. Shuffle'da 1B'deydi; şimdi 3B'de. 1A'ya geri eklenemez.
  const backwards = await previewEnrollments(teacher.id, S1A, [row("Zeynep Arslan", "261601001")]);
  check("3. Shuffle'daki öğrenci 1. Shuffle listesine eklenemez", backwards.rows[0].action === "ERROR" && backwards.rows[0].errors.some((e) => e.includes("3. Shuffle")), JSON.stringify(backwards.rows[0].errors));
  const fresh = await previewEnrollments(teacher.id, S3B, [row("Yeni Öğrenci", "261609999")]);
  check("Önceki kaydı olmayan öğrenci uyarıyla kabul edilir", fresh.rows[0].action === "CREATE" && fresh.rows[0].transfer?.hours == null && Boolean(fresh.rows[0].transfer?.warning), JSON.stringify(fresh.rows[0].transfer));
  const yearStart = await previewEnrollments(teacher.id, S0A, [row("Yeni Öğrenci", "261609999")]);
  check("0. Shuffle'da uyarı yoktur", yearStart.rows[0].action === "CREATE" && !yearStart.rows[0].transfer?.warning, JSON.stringify(yearStart.rows[0].transfer));

  console.log("\n— Hoca devamsızlık düzeltmesi");
  const can = await enrollmentId(S3A, "261601007");
  const corrected = await updateYdoAbsence(teacher.id, S3A, can, { localHours: 7, reason: "Test: 2 saat yanlış girilmiş." }, ctx);
  check("Bu shuffle'daki saat 9 → 7 düzeltilir (yıllık 47)", corrected.local === 7 && corrected.total === 47, JSON.stringify(corrected));
  const restored = await updateYdoAbsence(teacher.id, S3A, can, { localHours: 9, reason: "Test: geri alındı." }, ctx);
  check("Düzeltme geri alınır (yıllık 49)", restored.total === 49 && restored.yearlyLimit === 50, JSON.stringify(restored));
  await expectError("Zincirden gelen öğrencinin yıllık hakkı değiştirilemez", "YDO_YEARLY_LIMIT_INHERITED", () =>
    updateYdoAbsence(teacher.id, S3A, can, { yearlyLimit: 60, reason: "Test: deneme." }, ctx));
  const arda = await enrollmentId(S3B, "261601016");
  const ardaChain = await prisma.enrollment.findUniqueOrThrow({ where: { id: arda }, select: { ydoSourceEnrollmentId: true } });
  check("Yıl ortasında gelen öğrenci 2. Shuffle kaydına bağlı", Boolean(ardaChain.ydoSourceEnrollmentId));
  const audits = await prisma.auditLog.count({ where: { action: "YDO_ABSENCE_CORRECTED", entityId: can } });
  check("Her düzeltme denetim kaydına yazılır", audits >= 2, String(audits));

  console.log("\n— Rapor ve Excel");
  const report = await getCourseAttendanceReport(teacher.id, S3B);
  const weeks = [...new Set(report.sessions.map((s) => s.weekNumber))];
  check("Rapor sütunları tarih ve ders sırasıyla gösterilir", weeks.length === 1 && weeks[0] === null, weeks.join(","));
  const ardaRow = report.rows.find((r) => r.schoolNumberOnList === "261601016");
  check("Raporda yıl ortasında gelen öğrencinin hakkı 40, kalan 32", ardaRow?.ydo?.yearlyLimit === 40 && ardaRow?.ydo?.remaining === 32, JSON.stringify(ardaRow?.ydo));
  const workbook = JSON.stringify(buildAttendanceWorkbook(report));
  check("Excel'de yıllık toplam, hak ve kalan sütunları var", ["Yıllık toplam (saat)", "Yıllık hak (saat)", "Kalan hak (saat)"].every((h) => workbook.includes(h)));

  console.log("\n— Hoca paneli");
  const dashboard = await getTeacherDashboardData(teacher.id, new Date("2026-12-21T09:00:00+03:00"));
  const risk = dashboard.atRiskStudents.filter((s) => s.courseCode === CODE).map((s) => `${s.fullName}:${s.branchCode}:${s.absentCount}/${s.limit}`);
  check("Dikkat kartı: Oğuz ve Can (yalnız güncel 3. Shuffle)", risk.join("|") === "Oğuz Aslan:3A:56/50|Can Öztürk:3A:49/50", risk.join(" | "));
  // 21.12.2026 Pazartesi: bugünkü planda yalnız güncel shuffle şubeleri olur.
  const plan = dashboard.todayCourses.filter((c) => c.code === CODE).map((c) => c.id);
  check("Öğrencileri aktarılmış shuffle'lar plandan düşer", plan.length === 2 && plan.includes(S3A) && plan.includes(S3B), plan.join(","));

  console.log("\n— Öğrenci tarafı");
  const student = await prisma.user.upsert({
    where: { email: "ydo-senaryo-ogrenci@example.test" },
    create: { email: "ydo-senaryo-ogrenci@example.test", name: "Can Öztürk", normalizedName: normalizePersonName("Can Öztürk"), roles: ["STUDENT"] },
    update: {},
    select: { id: true },
  });
  await matchStudentEnrollments(student.id, "261601007", ctx);
  const matched = await prisma.enrollment.count({ where: { matchedUserId: student.id, course: { code: CODE } } });
  check("Öğrenci hesabı dört shuffle kaydıyla da eşleşir", matched === 4, String(matched));
  const list = await listStudentCourses(student.id);
  const mine = list.filter((item) => item.course.code === CODE);
  check("Öğrenci ana sayfasında yalnız güncel şube (3A) görünür", mine.length === 1 && mine[0].course.id === S3A, mine.map((m) => m.course.id).join(","));
  check("Öğrenci ana sayfası: 49/50, son 1 hak", mine[0]?.absentCount === 49 && mine[0]?.course.mandatoryAlertLimit === 50 && mine[0]?.isNearLimit === true, JSON.stringify(mine[0]));
  const detail = await getStudentCourseAttendanceDetail(student.id, S3A);
  check("Ders detayı: 40 devreden + 9 bu shuffle = 49 / 50", detail.summary.ydo?.carried === 40 && detail.summary.ydo?.local === 9 && detail.summary.ydo?.total === 49 && detail.summary.limit === 50, JSON.stringify(detail.summary.ydo));

  console.log(`\n${passed} kontrol geçti, ${failures.length} başarısız.`);
  failures.forEach((failure) => console.log(`  ✗ ${failure}`));
  process.exitCode = failures.length ? 1 : 0;
}

await main().finally(() => prisma.$disconnect());
