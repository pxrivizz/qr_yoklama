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
    enrollments: [{ id: "excused" }, { id: "absent" }, { id: "missing" }],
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

it("seçilen akademik dönemi ders sorgusuna uygular", async () => {
  findMany.mockResolvedValueOnce([]);

  await getTeacherDashboardData("teacher", new Date("2026-11-23T09:00:00Z"), "period-1");

  expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({
    where: expect.objectContaining({ academicPeriodId: "period-1" }),
  }));
});
