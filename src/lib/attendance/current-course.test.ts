import { describe, expect, it } from "vitest";

import { istanbulTimeOfDay, pickCurrentCourseId } from "./current-course";

const morning = {
  id: "morning",
  todayScheduleLabel: "10:00–11:50",
  todaySlots: [{ startTime: "10:00", endTime: "11:50" }],
};
const afternoon = {
  id: "afternoon",
  todayScheduleLabel: "14:00–15:50",
  todaySlots: [{ startTime: "14:00", endTime: "15:50" }],
};
const other = { id: "other" };

describe("pickCurrentCourseId", () => {
  it("selects the course whose lesson is in progress", () => {
    expect(pickCurrentCourseId([morning, afternoon, other], "10:30")).toBe("morning");
    expect(pickCurrentCourseId([morning, afternoon, other], "15:50")).toBe("afternoon");
  });

  it("selects a course up to 15 minutes before it starts", () => {
    expect(pickCurrentCourseId([morning, afternoon], "13:45")).toBe("afternoon");
    expect(pickCurrentCourseId([morning, afternoon], "13:44")).toBe("");
  });

  it("prefers the closest start when windows overlap", () => {
    const back = { id: "back", todayScheduleLabel: "x", todaySlots: [{ startTime: "11:00", endTime: "12:00" }] };
    expect(pickCurrentCourseId([morning, back], "10:50")).toBe("back");
  });

  it("assumes a one hour slot when the end time is missing", () => {
    const open = { id: "open", todayScheduleLabel: "09:00", todaySlots: [{ startTime: "09:00", endTime: null }] };
    expect(pickCurrentCourseId([open, afternoon], "09:59")).toBe("open");
    expect(pickCurrentCourseId([open, afternoon], "10:01")).toBe("");
  });

  it("falls back to the only course scheduled today", () => {
    const preparatory = { id: "prep", todayScheduleLabel: "4 ders saati" };
    expect(pickCurrentCourseId([preparatory, other], "08:00")).toBe("prep");
    expect(pickCurrentCourseId([morning, other], "18:00")).toBe("morning");
  });

  it("leaves the selection empty when nothing fits", () => {
    expect(pickCurrentCourseId([morning, afternoon, other], "18:00")).toBe("");
    expect(pickCurrentCourseId([other], "10:00")).toBe("");
  });
});

describe("istanbulTimeOfDay", () => {
  it("formats in Istanbul time", () => {
    expect(istanbulTimeOfDay(new Date("2026-12-21T07:05:00Z"))).toBe("10:05");
  });
});
