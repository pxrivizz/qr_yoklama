CREATE TABLE "CourseScheduleSlot" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT,

    CONSTRAINT "CourseScheduleSlot_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CourseScheduleSlot_courseId_weekday_idx" ON "CourseScheduleSlot"("courseId", "weekday");

ALTER TABLE "CourseScheduleSlot"
ADD CONSTRAINT "CourseScheduleSlot_courseId_fkey"
FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
