import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { AtRiskStudentsCard } from "./at-risk-students-card";

vi.mock("server-only", () => ({}));

const student = (index: number, isFailed = false) => ({
  enrollmentId: `e${index}`,
  fullName: `Öğrenci ${index}`,
  courseId: "course",
  courseCode: "BSM1011",
  branchCode: "1",
  absentCount: isFailed ? 4 : 3,
  limit: 4,
  isFailed,
});

it("renders nothing when no student is at risk", () => {
  expect(renderToStaticMarkup(<AtRiskStudentsCard students={[]} />)).toBe("");
});

it("links each student to the course list with the risk filter and folds the rest after five", () => {
  const html = renderToStaticMarkup(
    <AtRiskStudentsCard students={[student(1, true), ...Array.from({ length: 6 }, (_, i) => student(i + 2))]} />,
  );

  expect(html).toContain("Dikkat gerektirenler");
  expect(html).toContain('href="/ogretmen/ders/course/ogrenciler?filtre=riskli"');
  expect(html).toContain("4/4");
  expect(html).toContain("· Şube 1");
  expect(html).toContain("bg-error-container");
  expect(html).toContain("7 öğrencinin hepsini gör");
  expect(html.split("<li>").length - 1).toBe(7);
});
