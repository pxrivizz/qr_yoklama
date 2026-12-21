import { expect, it, vi } from "vitest";

import { getTeacherDashboardData } from "./service";

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: { course: { findMany } } }));

it("includes all open sessions and uses Istanbul's date to suggest the next planned lesson", async () => {
  const standardCourse = {
    id: "standard",
    name: "Bilgisayar Ağları",
    code: "BLM101",
    attendanceMode: "STANDARD",
    totalWeeks: 14,
    weeklySessionCount: 1,
    preparatoryDayPlans: [],
    mandatoryAlertLimit: null,
    enrollments: [],
    attendanceSessions: [],
  };

  findMany.mockResolvedValueOnce([
    standardCourse,
    ...Array.from({ length: 5 }, (_, index) => ({
      ...standardCourse,
      id: `active-${index}`,
      attendanceSessions: [{
        id: `session-${index}`,
        status: "ACTIVE",
        startedAt: new Date(`2026-11-22T${10 + index}:00:00Z`),
      }],
    })),
    {
      ...standardCourse,
      id: "preparatory",
      attendanceMode: "PREPARATORY",
      preparatoryDayPlans: [{ weekday: 1, lessonCount: 3 }, { weekday: 3, lessonCount: 2 }],
      attendanceSessions: [{
        id: "completed-first-period",
        status: "CLOSED",
        slotType: "CALENDAR_PERIOD",
        sessionDate: new Date("2026-11-23"),
        lessonPeriod: 1,
      }],
    },
  ]);

  // Sunday in UTC is already Monday in Istanbul.
  const dashboard = await getTeacherDashboardData("teacher", new Date("2026-11-22T22:00:00Z"));

  expect(dashboard.today).toBe("2026-11-23");
  expect(dashboard.activeCourses.map(({ id }) => id)).toEqual([
    "active-4", "active-3", "active-2", "active-1", "active-0",
  ]);
  expect(dashboard.todayCourses).toMatchObject([
    { id: "preparatory", lessonCount: 3, nextPeriod: 2 },
  ]);
  expect(dashboard.upcoming).toMatchObject({
    date: "2026-11-25",
    courses: [{ id: "preparatory", lessonCount: 2 }],
  });
  expect(dashboard.standardCourses.map(({ id }) => id)).toEqual(["standard"]);
});

it("does not include excused sessions in the absence warning", async () => {
  findMany.mockResolvedValueOnce([{
    id: "course",
    name: "Bilgisayar Ağları",
    code: "BLM101",
    attendanceMode: "STANDARD",
    totalWeeks: 14,
    weeklySessionCount: 1,
    preparatoryDayPlans: [],
    mandatoryAlertLimit: 1,
    enrollments: [
      { id: "excused", fullNameOnList: "Ece Mazeretli", isMandatory: true },
      { id: "absent", fullNameOnList: "Ada Gelmedi", isMandatory: true },
      { id: "missing", fullNameOnList: "Can Kayıtsız", isMandatory: true },
    ],
    attendanceSessions: [{
      id: "session",
      status: "CLOSED",
      slotType: "WEEKLY",
      weekNumber: 1,
      sessionIndexInWeek: 1,
      attendanceRecords: [
        { enrollmentId: "excused", status: "EXCUSED" },
        { enrollmentId: "absent", status: "ABSENT" },
      ],
    }],
  }]);

  const dashboard = await getTeacherDashboardData("teacher");
  expect(dashboard.alertStudentCount).toBe(2);
});

it("öğrencileri bir sonraki shuffle'a aktarılmış hazırlık dersini güncel saymaz", async () => {
  const ydoCourse = (id: string, ydoPhase: number, transferred: number, current: number) => ({
    id,
    name: `YDO ${id}`,
    code: "YDO101",
    attendanceMode: "PREPARATORY",
    ydoPhase,
    totalWeeks: 8,
    weeklySessionCount: 20,
    preparatoryDayPlans: [{ weekday: 1, lessonCount: 4 }],
    mandatoryAlertLimit: null,
    enrollments: Array.from({ length: current }, (_, index) => ({ id: `${id}-${index}`, fullNameOnList: "Öğrenci", isMandatory: true })),
    _count: { enrollments: transferred },
    attendanceSessions: [],
  });
  findMany.mockResolvedValueOnce([
    // 3 öğrenci 1. Shuffle'a aktarıldı, 1 öğrenci ayrıldı ve 0. Shuffle'da kaldı
    ydoCourse("shuffle-0", 0, 3, 1),
    ydoCourse("shuffle-1", 1, 0, 3),
    ydoCourse("empty", 2, 0, 0),
  ]);

  // 2026-11-23 Pazartesi
  const dashboard = await getTeacherDashboardData("teacher", new Date("2026-11-23T09:00:00Z"));

  expect(dashboard.todayCourses.map(({ id }) => id).sort()).toEqual(["empty", "shuffle-1"]);
  expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({
    where: expect.not.objectContaining({ academicPeriodId: expect.anything() }),
  }));
});

it("standart fakülte derslerinin gün ve saat programını Bugün ve yaklaşan planda saat sırasıyla gösterir", async () => {
  findMany.mockResolvedValueOnce([
    {
      id: "afternoon",
      name: "Veri Tabanı Yönetim Sistemleri - Şube 1",
      code: "BSM205",
      attendanceMode: "STANDARD",
      totalWeeks: 15,
      weeklySessionCount: 1,
      preparatoryDayPlans: [],
      scheduleSlots: [{ weekday: 2, startTime: "13:30", endTime: "15:20" }],
      mandatoryAlertLimit: null,
      enrollments: [],
      attendanceSessions: [],
    },
    {
      id: "morning",
      name: "Nesne Yönelimli Programlama - Şube 1",
      code: "BSM203",
      attendanceMode: "STANDARD",
      totalWeeks: 15,
      weeklySessionCount: 2,
      preparatoryDayPlans: [],
      scheduleSlots: [
        { weekday: 2, startTime: "09:30", endTime: "11:20" },
        { weekday: 4, startTime: "10:30", endTime: null },
      ],
      mandatoryAlertLimit: null,
      enrollments: [],
      attendanceSessions: [],
    },
  ]);

  // 2026-12-15 Salı (weekday = 2)
  const dashboard = await getTeacherDashboardData("teacher", new Date("2026-12-15T08:00:00Z"));

  expect(dashboard.hasSchedule).toBe(true);
  expect(dashboard.todayCourses.map((c) => ({ id: c.id, label: c.scheduleLabel }))).toEqual([
    { id: "morning", label: "09:30–11:20" },
    { id: "afternoon", label: "13:30–15:20" },
  ]);
  expect(dashboard.upcoming).toEqual({
    date: "2026-12-17",
    courses: [
      {
        id: "morning",
        name: "Nesne Yönelimli Programlama - Şube 1",
        code: "BSM203",
        lessonCount: 1,
        scheduleLabel: "10:30",
      },
    ],
  });
});

it("lists students who reached the absence limit or have one absence left, most critical first", async () => {
  const session = (id: string, records: Array<{ enrollmentId: string; status: string }>) => ({
    id,
    status: "CLOSED",
    slotType: "WEEKLY",
    weekNumber: 1,
    sessionIndexInWeek: 1,
    attendanceRecords: records,
  });

  findMany.mockResolvedValueOnce([{
    id: "course",
    name: "Bilgisayar Ağları",
    code: "BLM101",
    attendanceMode: "STANDARD",
    totalWeeks: 14,
    weeklySessionCount: 1,
    preparatoryDayPlans: [],
    mandatoryAlertLimit: 3,
    enrollments: [
      { id: "safe", fullNameOnList: "Ali Güvenli", isMandatory: true },
      { id: "near", fullNameOnList: "Zeynep Sınırda", isMandatory: true },
      { id: "failed", fullNameOnList: "Mert Kalan", isMandatory: true },
    ],
    attendanceSessions: [
      session("s1", [{ enrollmentId: "safe", status: "PRESENT" }, { enrollmentId: "near", status: "ABSENT" }]),
      session("s2", [{ enrollmentId: "safe", status: "PRESENT" }, { enrollmentId: "near", status: "ABSENT" }]),
      session("s3", [{ enrollmentId: "safe", status: "PRESENT" }, { enrollmentId: "near", status: "PRESENT" }]),
    ],
  }]);

  const dashboard = await getTeacherDashboardData("teacher");

  expect(dashboard.alertStudentCount).toBe(1);
  expect(dashboard.atRiskStudents).toEqual([
    { enrollmentId: "failed", fullName: "Mert Kalan", courseId: "course", courseCode: "BLM101", branchCode: null, absentCount: 3, limit: 3, isFailed: true },
    { enrollmentId: "near", fullName: "Zeynep Sınırda", courseId: "course", courseCode: "BLM101", branchCode: null, absentCount: 2, limit: 3, isFailed: false },
  ]);
});
