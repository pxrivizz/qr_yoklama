"use client";

import { useState } from "react";

import type { YdoActivePeriod } from "@/lib/ydo/absence";

import { CourseForm } from "@/components/teacher/course-form";
import {
  CourseExcelImport,
  type PreparedCourseImport,
} from "@/components/teacher/course-excel-import";
import { Button } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";

export function CourseCreateModal({
  activePeriod,
}: {
  activePeriod?: YdoActivePeriod | null;
}) {
  const [open, setOpen] = useState(false);
  const [preparedImport, setPreparedImport] = useState<PreparedCourseImport>();

  function closeModal() {
    setOpen(false);
    setPreparedImport(undefined);
  }

  return (
    <>
      <Button type="button" className="gap-2" onClick={() => setOpen(true)}>
        <MaterialIcon name="add" /> Yeni ders
      </Button>
      <Modal
        open={open}
        onClose={closeModal}
        closeOnBackdrop={false}
        closeOnEscape={false}
        title="Yeni ders ekle"
        description="Ders bilgilerini ve yoklama kurallarını belirleyin."
        className="max-w-6xl"
      >
        <div className="-m-5 sm:-m-6">
          <CourseForm
            initialValues={{
              name: preparedImport?.metadata?.courseName,
              code: preparedImport?.metadata?.courseCode,
              branchCode: preparedImport?.metadata?.branchCode?.replace(/^şube\s+/iu, "").trim(),
            }}
            activePeriod={activePeriod}
            enrollmentFile={preparedImport?.file}
            importedStudentCount={preparedImport?.summary.valid}
            onSaved={closeModal}
            onCancel={closeModal}
            presentation="create"
            supplementaryContent={<CourseExcelImport compact onPrepared={setPreparedImport} />}
          />
        </div>
      </Modal>
    </>
  );
}
