"use client";

import { AttendanceScanFlow } from "@/components/student/attendance-scan-flow";
import { Modal } from "@/components/ui/modal";

type StudentQrModalProps = {
  open: boolean;
  onClose: () => void;
  targetCourseId?: string;
  targetCourseName?: string;
  targetCourseCode?: string;
  onSuccess?: (courseName: string) => void;
};

export function StudentQrModal({
  open,
  onClose,
  targetCourseId,
  targetCourseName,
  targetCourseCode,
  onSuccess,
}: StudentQrModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="bare"
      title={targetCourseName ? `QR Yoklama · ${targetCourseName}` : "Ders QR Kodu Oku"}
      className="bg-ink"
    >
      {open && (
        <AttendanceScanFlow
          autoStart
          targetCourseId={targetCourseId}
          targetCourseName={targetCourseName}
          targetCourseCode={targetCourseCode}
          closeLabel="Pencereyi kapat"
          onClose={onClose}
          onDone={onClose}
          onSuccess={onSuccess}
        />
      )}
    </Modal>
  );
}
