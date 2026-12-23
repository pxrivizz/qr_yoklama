"use client";

import { useRouter } from "next/navigation";
import { FormEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";
import { Input, Textarea } from "@/components/ui/input";
import { StatusMessage } from "@/components/ui/status-message";
import { YdoCarryField, ydoTransferSource } from "@/components/teacher/ydo-carry-field";
import { CourseLocationNetwork } from "@/components/teacher/course-location-network";
import {
  SCHEDULE_WEEKDAYS,
  WEEKDAYS,
  type CourseScheduleSlotItem,
  type PreparatoryDayPlan,
} from "@/lib/attendance/slot";
import { courseNameWithoutBranch } from "@/lib/courses/imported-course-name";
import { CAMPUS_EDUROAM_CIDR, DEFAULT_CAMPUS_LOCATION, findCampusLocationPreset } from "@/lib/locations/campus-locations";
import {
  isYdoPhase,
  type summarizeYearlyLimits,
  YDO_FIRST_PHASE,
  YDO_PHASES,
  YDO_YEARLY_LIMIT_MAX,
  ydoPhaseLongLabel,
  type YdoPhaseNumber,
} from "@/lib/ydo/absence";
import { carryEntries, setCarryEdit, type YdoCarryEdits, type YdoTransferPreview } from "@/lib/ydo/carry-edits";
import { ydoBlockSchema } from "@/lib/ydo/schema";

type VerificationMode = "REQUIRED" | "DISABLED";

type EditableCourse = {
  id: string;
  name: string;
  code: string;
  branchCode: string;
  schoolLat: number;
  schoolLng: number;
  allowedRadiusMeters: number;
  allowedIpRanges: string[];
  weeklySessionCount: number;
  totalWeeks: number;
  attendanceMode: "STANDARD" | "PREPARATORY";
  academicPeriod?: { name: string } | null;
  ydoPhase?: number | null;
  preparatoryDayPlans: PreparatoryDayPlan[];
  scheduleSlots?: CourseScheduleSlotItem[];
  mandatoryAlertLimit: number | null;
  ydoLimitInherited?: boolean;
  attendancePolicy: {
    photoMode: VerificationMode;
    networkMode: VerificationMode;
    locationMode: VerificationMode;
    deviceMode: VerificationMode;
    maxLocationAccuracyMeters: number | null;
    lateAfterMinutes: number | null;
  };
  _count?: { attendanceSessions: number };
};

type CourseFormProps = {
  course?: EditableCourse;
  initialValues?: { name?: string; code?: string; branchCode?: string };
  enrollmentFile?: File;
  importedStudentCount?: number;
  onSaved?: () => void;
  onCancel?: () => void;
  presentation?: "default" | "create";
  supplementaryContent?: ReactNode;
};

type YdoPreviewRow = {
  rowNumber: number;
  fullName: string;
  schoolNumber: string;
  errors: string[];
  transfer?: YdoTransferPreview;
};

type YearlyLimits = ReturnType<typeof summarizeYearlyLimits>;

type ApiErrorBody = {
  error?: { message?: string; fields?: Record<string, string[] | undefined> };
};

type FieldErrors = Record<string, string>;

function roundCoordinate(value: number) {
  return Number(value.toFixed(4));
}

/** Devamsızlık hakkı alanının hali: normal ders (1–100) veya YDO yıllık hak (1–500 saat). */
function absenceLimitMode(ydoPhase: number | null) {
  return isYdoPhase(ydoPhase) ? ("yearly" as const) : ("standard" as const);
}

function validateCourseFields(
  values: FormData,
  ipRestrictionEnabled: boolean,
  attendanceMode: "STANDARD" | "PREPARATORY",
  limitMode: ReturnType<typeof absenceLimitMode>,
  limitOptional: boolean,
): FieldErrors {
  const errors: FieldErrors = {};
  const requiredFields: Array<readonly [string, string]> = [
    ["name", "Ders adı"],
    ["code", "Ders kodu"],
    ["schoolLat", "Okul enlemi"],
    ["schoolLng", "Okul boylamı"],
    ["allowedRadiusMeters", "Yoklama alanı"],
    ["totalWeeks", "Toplam hafta"],
  ];
  if (!limitOptional) {
    requiredFields.push(["mandatoryAlertLimit", limitMode === "yearly" ? "Yıllık devamsızlık hakkı" : "Devamsızlık hakkı"]);
  }

  if (attendanceMode === "STANDARD") {
    requiredFields.push(["weeklySessionCount", "Haftalık yoklama"]);
  }

  if (ipRestrictionEnabled) {
    requiredFields.push(["allowedIpRanges", "İzin verilen IP aralıkları"]);
  }

  for (const [field, label] of requiredFields) {
    if (!String(values.get(field) ?? "").trim()) {
      errors[field] = `${label} boş bırakılamaz.`;
    }
  }

  const numericRules = [
    ["schoolLat", -90, 90, "Okul enlemi -90 ile 90 arasında olmalıdır."],
    ["schoolLng", -180, 180, "Okul boylamı -180 ile 180 arasında olmalıdır."],
    ["allowedRadiusMeters", 10, 2_000, "Yoklama alanı 10 ile 2000 metre arasında olmalıdır."],
    ["totalWeeks", 1, 52, "Toplam hafta 1 ile 52 arasında olmalıdır."],
  ] as const;

  const rules: Array<readonly [string, number, number, string]> = [...numericRules];
  if (limitMode === "standard") {
    rules.push(["mandatoryAlertLimit", 1, 100, "Devamsızlık hakkı 1 ile 100 arasında olmalıdır."]);
  } else if (limitMode === "yearly") {
    rules.push([
      "mandatoryAlertLimit",
      1,
      YDO_YEARLY_LIMIT_MAX,
      `Yıllık devamsızlık hakkı 1 ile ${YDO_YEARLY_LIMIT_MAX} saat arasında olmalıdır.`,
    ]);
  }
  if (attendanceMode === "STANDARD") {
    rules.push(["weeklySessionCount", 1, 10, "Haftalık yoklama 1 ile 10 arasında olmalıdır."]);
  }

  for (const [field, minimum, maximum, message] of rules) {
    if (errors[field]) continue;
    if (field === "mandatoryAlertLimit" && limitOptional && !String(values.get(field) ?? "").trim()) continue;
    const value = Number(values.get(field));
    if (!Number.isFinite(value) || value < minimum || value > maximum) {
      errors[field] = message;
    }
  }

  return errors;
}

export function CourseForm({
  course,
  initialValues,
  enrollmentFile,
  importedStudentCount,
  onSaved,
  onCancel,
  presentation = "default",
  supplementaryContent,
}: CourseFormProps) {
  const router = useRouter();
  const [name, setName] = useState(course?.branchCode ? courseNameWithoutBranch(course.name) : course?.name ?? initialValues?.name ?? "");
  const [code, setCode] = useState(course?.code ?? initialValues?.code ?? "");
  const [branchCode, setBranchCode] = useState(course?.branchCode ?? initialValues?.branchCode ?? "");
  const [weeklyCount, setWeeklyCount] = useState(course?.weeklySessionCount ?? 3);
  const [totalWeeks, setTotalWeeks] = useState(course?.totalWeeks ?? 9);
  const [attendanceMode, setAttendanceMode] = useState<"STANDARD" | "PREPARATORY">(
    course?.attendanceMode ?? "STANDARD",
  );
  const [ydoPhase, setYdoPhase] = useState<YdoPhaseNumber>(YDO_FIRST_PHASE);
  const plannedWeeks = !course && attendanceMode === "PREPARATORY" ? 8 : totalWeeks;
  const [attachLegacyYdo, setAttachLegacyYdo] = useState(false);
  const [ydoPreview, setYdoPreview] = useState<{
    file: File;
    key: string;
    rows: YdoPreviewRow[];
    invalid: number;
    yearlyLimits?: YearlyLimits;
    carryEdits: YdoCarryEdits;
  }>();
  /** Hocanın yazdığı hak; undefined: dokunulmadı, sistem değeri gösterilir. */
  const [limitInput, setLimitInput] = useState<string>();
  const formYdoPhase = isYdoPhase(course?.ydoPhase)
    ? course.ydoPhase
    : attendanceMode === "PREPARATORY" && (!course || attachLegacyYdo)
      ? ydoPhase
      : null;
  const limitMode = absenceLimitMode(formYdoPhase);
  const ydoInput = { phase: ydoPhase };
  const ydoKey = JSON.stringify(ydoInput);
  const activeYdoPreview =
    ydoPreview?.key === ydoKey && ydoPreview.file === enrollmentFile ? ydoPreview : undefined;
  const previewSectionRef = useRef<HTMLElement>(null);
  const previewFile = activeYdoPreview?.file;
  // Önizleme formun altında açılır; hoca kaydetmeden önce saatleri görsün.
  useEffect(() => {
    if (previewFile) previewSectionRef.current?.scrollIntoView({ block: "center" });
  }, [previewFile, ydoKey]);
  const isLaterShuffle = isYdoPhase(formYdoPhase) && formYdoPhase !== YDO_FIRST_PHASE;
  const yearlyLimits = isLaterShuffle ? activeYdoPreview?.yearlyLimits : undefined;
  const systemLimit = yearlyLimits?.suggested ?? null;
  const limitValue = limitInput ?? String(course?.mandatoryAlertLimit ?? systemLimit ?? "");
  // Hakkı boş olan eski shuffle dersi, hakka dokunulmadan da düzenlenebilir.
  const isLegacyLimit = isYdoPhase(course?.ydoPhase) && course.mandatoryAlertLimit === null;
  const carried = carryEntries(isLaterShuffle ? activeYdoPreview?.rows ?? [] : [], activeYdoPreview?.carryEdits ?? {});
  const [preparatoryDayPlans, setPreparatoryDayPlans] = useState<PreparatoryDayPlan[]>(
    () => WEEKDAYS.map(({ weekday }) => ({
      weekday,
      lessonCount: course?.preparatoryDayPlans.find((plan) => plan.weekday === weekday)?.lessonCount ?? 0,
    })),
  );
  const preparatoryWeeklyTotal = preparatoryDayPlans.reduce(
    (total, plan) => total + plan.lessonCount,
    0,
  );
  const [scheduleSlots, setScheduleSlots] = useState<Array<{ weekday: number; startTime: string; endTime: string }>>(
    () =>
      course?.scheduleSlots?.length
        ? course.scheduleSlots.map((slot) => ({
            weekday: slot.weekday,
            startTime: slot.startTime,
            endTime: slot.endTime ?? "",
          }))
        : course
          ? []
          : [{ weekday: 0, startTime: "", endTime: "" }],
  );
  const [schoolLat, setSchoolLat] = useState(() =>
    roundCoordinate(course?.schoolLat ?? DEFAULT_CAMPUS_LOCATION.latitude),
  );
  const [schoolLng, setSchoolLng] = useState(() =>
    roundCoordinate(course?.schoolLng ?? DEFAULT_CAMPUS_LOCATION.longitude),
  );
  const [allowedRadiusMeters, setAllowedRadiusMeters] = useState(
    course?.allowedRadiusMeters ?? 100,
  );
  const [allowedIpRanges, setAllowedIpRanges] = useState(
    course?.allowedIpRanges.join("\n") ?? CAMPUS_EDUROAM_CIDR,
  );
  const [photoMode, setPhotoMode] = useState<VerificationMode>(course?.attendancePolicy.photoMode ?? "REQUIRED");
  const [networkMode, setNetworkMode] = useState<VerificationMode>(course?.attendancePolicy.networkMode ?? "REQUIRED");
  const ipRestrictionEnabled = networkMode === "REQUIRED";
  const [locationMode, setLocationMode] = useState<VerificationMode>(course?.attendancePolicy.locationMode ?? "REQUIRED");
  const [deviceMode, setDeviceMode] = useState<VerificationMode>(course?.attendancePolicy.deviceMode ?? "REQUIRED");
  const [maxLocationAccuracyMeters, setMaxLocationAccuracyMeters] = useState<number | "">(
    course?.attendancePolicy.maxLocationAccuracyMeters ?? "",
  );
  const [lateAfterMinutes, setLateAfterMinutes] = useState<number | "">(
    course?.attendancePolicy.lateAfterMinutes ?? "",
  );
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; variant: "success" | "error" }>();
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const isEditing = Boolean(course);
  const importSignature = `${initialValues?.name ?? ""}\u0000${initialValues?.code ?? ""}\u0000${initialValues?.branchCode ?? ""}`;
  const [previousImportSignature, setPreviousImportSignature] = useState(importSignature);

  if (!course && importSignature !== previousImportSignature) {
    setPreviousImportSignature(importSignature);
    setName(initialValues?.name ?? "");
    setCode(initialValues?.code ?? "");
    setBranchCode(initialValues?.branchCode ?? "");
  }

  function clearFieldError(field: string) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(undefined);

    const form = event.currentTarget;
    const values = new FormData(form);
    // Önizleme yıllık hakkı sistemden dolduracağı için önizlemeden önce hak boş olabilir.
    const isPreviewStep = !isEditing && Boolean(enrollmentFile) && attendanceMode === "PREPARATORY" && !activeYdoPreview;
    const validationErrors = validateCourseFields(
      values,
      ipRestrictionEnabled,
      attendanceMode,
      limitMode,
      isLegacyLimit || isPreviewStep,
    );
    if (attendanceMode === "PREPARATORY" && preparatoryWeeklyTotal === 0) {
      validationErrors.preparatoryDayPlans = "En az bir gün için ders sayısı girin.";
    }
    const activeScheduleRows =
      attendanceMode === "STANDARD"
        ? scheduleSlots.filter((slot) => slot.weekday > 0 || slot.startTime.trim() !== "" || slot.endTime.trim() !== "")
        : [];
    if (attendanceMode === "STANDARD") {
      if (!isEditing && activeScheduleRows.length === 0) {
        validationErrors.scheduleSlots = "Dersin yapılacağı en az bir gün ve başlangıç saatini seçin.";
      } else {
        for (const slot of activeScheduleRows) {
          if (slot.weekday < 1 || slot.weekday > 7 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.startTime)) {
            validationErrors.scheduleSlots = "Her ders programı satırı için gün ve başlangıç saatini seçin.";
            break;
          }
          if (slot.endTime && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.endTime) || slot.endTime <= slot.startTime)) {
            validationErrors.scheduleSlots = "Bitiş saati başlangıç saatinden sonra olmalıdır.";
            break;
          }
        }
      }
    }
    if (
      locationMode === "REQUIRED" && maxLocationAccuracyMeters !== "" &&
      (!Number.isInteger(maxLocationAccuracyMeters) || maxLocationAccuracyMeters < 10 || maxLocationAccuracyMeters > 5000)
    ) {
      validationErrors.maxLocationAccuracyMeters = "Konum sapması 10 ile 5000 metre arasında tam sayı olmalıdır.";
    }
    if (
      lateAfterMinutes !== "" &&
      (!Number.isInteger(lateAfterMinutes) || lateAfterMinutes < 1 || lateAfterMinutes > 240)
    ) {
      validationErrors.lateAfterMinutes = "Geç katılım eşiği 1 ile 240 dakika arasında tam sayı olmalıdır.";
    }
    const configuringYdo =
      attendanceMode === "PREPARATORY" && !isYdoPhase(course?.ydoPhase) && (!course || attachLegacyYdo);
    const block = configuringYdo ? ydoBlockSchema.safeParse(ydoInput) : undefined;
    if (block && !block.success) {
      validationErrors.ydo = block.error.issues[0]?.message ?? "Shuffle bilgilerini kontrol edin.";
    }
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setMessage({
        text: "Dersi kaydetmeden önce işaretlenen zorunlu alanları doldurun.",
        variant: "error",
      });
      const firstInvalidField = Object.keys(validationErrors)[0];
      (form.elements.namedItem(firstInvalidField) as HTMLElement | null)?.focus();
      return;
    }

    setFieldErrors({});
    setPending(true);
    const mandatoryLimit = String(values.get("mandatoryAlertLimit") ?? "").trim();
    const payload = {
      name: String(values.get("name")),
      code: String(values.get("code")),
      branchCode,
      schoolLat: Number(values.get("schoolLat")),
      schoolLng: Number(values.get("schoolLng")),
      allowedRadiusMeters,
      allowedIpRanges: ipRestrictionEnabled
        ? String(values.get("allowedIpRanges"))
          .split(/[\n,]+/)
          .map((value) => value.trim())
          .filter(Boolean)
        : [],
      weeklySessionCount: attendanceMode === "PREPARATORY"
        ? preparatoryWeeklyTotal
        : Number(values.get("weeklySessionCount")),
      totalWeeks: Number(values.get("totalWeeks")),
      attendanceMode,
      ydo: block?.success ? block.data : undefined,
      preparatoryDayPlans: attendanceMode === "PREPARATORY" ? preparatoryDayPlans : [],
      scheduleSlots:
        attendanceMode === "STANDARD"
          ? activeScheduleRows.map((slot) => ({
              weekday: slot.weekday,
              startTime: slot.startTime,
              endTime: slot.endTime || null,
            }))
          : [],
      mandatoryAlertLimit: mandatoryLimit ? Number(mandatoryLimit) : null,
      ydoLimitInherited: !isEditing && systemLimit !== null && Number(mandatoryLimit) === systemLimit ? true : undefined,
      attendancePolicy: {
        photoMode,
        networkMode: ipRestrictionEnabled ? networkMode : "DISABLED",
        locationMode,
        deviceMode,
        maxLocationAccuracyMeters: locationMode === "DISABLED" || maxLocationAccuracyMeters === ""
          ? null
          : maxLocationAccuracyMeters,
        lateAfterMinutes: lateAfterMinutes === "" ? null : lateAfterMinutes,
      },
    };

    try {
      const upload = !isEditing && enrollmentFile ? new FormData() : undefined;
      if (upload && enrollmentFile) {
        if (block?.success && !activeYdoPreview) {
          const request = new FormData();
          request.set("file", enrollmentFile);
          request.set("ydo", JSON.stringify(block.data));
          const previewResponse = await fetch("/api/courses/import-preview", {
            method: "POST",
            body: request,
          });
          const previewBody = (await previewResponse.json()) as ApiErrorBody & {
            data?: {
              rows: YdoPreviewRow[];
              summary: { invalid: number };
              ydo?: { yearlyLimits?: YearlyLimits };
            };
          };
          if (!previewResponse.ok || !previewBody.data) {
            throw new Error(previewBody.error?.message ?? "YDO aktarımı önizlenemedi.");
          }
          setYdoPreview({
            file: enrollmentFile,
            key: ydoKey,
            rows: previewBody.data.rows,
            invalid: previewBody.data.summary.invalid,
            yearlyLimits: previewBody.data.ydo?.yearlyLimits,
            carryEdits: {},
          });
          if (!mandatoryLimit && (block.data.phase === YDO_FIRST_PHASE || !previewBody.data.ydo?.yearlyLimits?.suggested)) {
            setFieldErrors({
              mandatoryAlertLimit: block.data.phase === YDO_FIRST_PHASE
                ? "Yıllık devamsızlık hakkını girin."
                : "Listedeki öğrencilerin sistemde yıllık hakkı yok; elle girin.",
            });
          }
          return;
        }
        if (activeYdoPreview?.invalid || carried.invalid) return;
        upload.set("course", JSON.stringify(payload));
        upload.set("file", enrollmentFile);
        if (Object.keys(carried.entries).length > 0) upload.set("carried", JSON.stringify(carried.entries));
      }
      const response = await fetch(course ? `/api/courses/${course.id}` : "/api/courses", {
        method: course ? "PATCH" : "POST",
        headers: upload ? undefined : { "content-type": "application/json" },
        body: upload ?? JSON.stringify(payload),
      });
      const body = (await response.json()) as ApiErrorBody;

      if (!response.ok) {
        if (body.error?.fields) {
          const apiFieldErrors = Object.fromEntries(
            Object.entries(body.error.fields)
              .map(([field, errors]) => [field, errors?.find(Boolean)])
              .filter((entry): entry is [string, string] => Boolean(entry[1])),
          );
          setFieldErrors(apiFieldErrors);
        }
        const fieldMessage = body.error?.fields
          ? Object.values(body.error.fields).flat().find(Boolean)
          : undefined;
        throw new Error(fieldMessage ?? body.error?.message ?? "Ders kaydedilemedi.");
      }

      setMessage({
        text: isEditing
          ? "Ders güncellendi."
          : enrollmentFile
            ? `Ders ve ${importedStudentCount ?? "Excel'deki"} öğrenci oluşturuldu.`
            : "Ders oluşturuldu.",
        variant: "success",
      });
      if (!isEditing) {
        form.reset();
        setName("");
        setCode("");
        setBranchCode("");
        setWeeklyCount(3);
        setTotalWeeks(9);
        setAttendanceMode("STANDARD");
        setYdoPhase(YDO_FIRST_PHASE);
        setAttachLegacyYdo(false);
        setYdoPreview(undefined);
        setLimitInput(undefined);
        setPreparatoryDayPlans(WEEKDAYS.map(({ weekday }) => ({ weekday, lessonCount: 0 })));
        setScheduleSlots([{ weekday: 0, startTime: "", endTime: "" }]);
        setSchoolLat(roundCoordinate(DEFAULT_CAMPUS_LOCATION.latitude));
        setSchoolLng(roundCoordinate(DEFAULT_CAMPUS_LOCATION.longitude));
        setAllowedRadiusMeters(100);
        setAllowedIpRanges(CAMPUS_EDUROAM_CIDR);
        setPhotoMode("REQUIRED");
        setNetworkMode("REQUIRED");
        setLocationMode("REQUIRED");
        setDeviceMode("REQUIRED");
        setMaxLocationAccuracyMeters("");
        setLateAfterMinutes("");
        setFieldErrors({});
      }
      router.refresh();
      onSaved?.();
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : "Ders kaydedilemedi.",
        variant: "error",
      });
    } finally {
      setPending(false);
    }
  }

  const limitHint = limitMode === "standard"
    ? "Öğrencinin başarısız sayılmadan önce kullanabileceği devamsızlık sayısı."
    : isLegacyLimit
      ? "Boş bırakılırsa hak önceki shuffle'dan gelir. Yazarsanız listedeki herkese uygulanır."
      : course?.ydoLimitInherited
        ? "Öğrencinin önceki shuffle'dan gelen hakkı önceliklidir. Değiştirirseniz listedeki herkese uygulanır."
        : systemLimit === null
          ? isLaterShuffle && !course && !activeYdoPreview
            ? "Excel önizlenince sistemdeki hak dolu gelir; yoksa elle girin."
            : "Öğrencinin yıl boyunca bütün shuffle'larda kullanabileceği toplam devamsızlık saati."
          : Number(limitValue) === systemLimit
            ? "Sistemden geldi. Değiştirirseniz listedeki herkese uygulanır."
            : `Elle girildi, listedeki herkese uygulanır · sistem: ${systemLimit} saat`;

  const absenceField = (
    <div className="grid content-start gap-1.5">
      <Input
        key={limitMode}
        name="mandatoryAlertLimit"
        label={limitMode === "yearly" ? "Yıllık devamsızlık hakkı (saat)" : "Devamsızlık hakkı"}
        required={!isLegacyLimit}
        type="number"
        min="1"
        max={limitMode === "yearly" ? String(YDO_YEARLY_LIMIT_MAX) : "100"}
        value={limitValue}
        placeholder={limitMode === "yearly" ? "Örn. 50" : "Örn. 4"}
        hint={limitHint}
        error={fieldErrors.mandatoryAlertLimit}
        onChange={(event) => {
          setLimitInput(event.target.value);
          clearFieldError("mandatoryAlertLimit");
        }}
      />
      {yearlyLimits && yearlyLimits.distribution.length > 1 && (
        <p className="text-xs text-on-warning-container">
          Listede farklı haklar var:{" "}
          {yearlyLimits.distribution.map(({ limit, count }) => `${limit} (${count} öğrenci)`).join(", ")}.
          {Number(limitValue) === systemLimit && " Dokunmazsanız herkes kendi hakkını korur."}
        </p>
      )}
    </div>
  );

  const identityFields = (
    <div className={presentation === "create" ? "grid gap-4" : "grid gap-4 sm:grid-cols-3"}>
      <label className="block font-label-sm text-label-sm text-on-surface">
        Ders türü
        <select
          name="attendanceMode"
          value={attendanceMode}
          disabled={Boolean(course?._count?.attendanceSessions || isYdoPhase(course?.ydoPhase))}
          onChange={(event) => {
            const nextMode = event.target.value as "STANDARD" | "PREPARATORY";
            setAttendanceMode(nextMode);
            setLimitInput(undefined);
            clearFieldError("mandatoryAlertLimit");
            clearFieldError("preparatoryDayPlans");
            clearFieldError("weeklySessionCount");
            clearFieldError("ydo");
          }}
          className="mt-1.5 min-h-11 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-3 font-body-md text-body-md text-on-surface outline-none focus:border-ink focus:ring-4 focus:ring-ink/10 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="STANDARD">Fakülte dersi</option>
          <option value="PREPARATORY">Yabancı Diller M.Y.O. / Hazırlık</option>
        </select>
      </label>
      <Input name="name" label="Ders adı" required autoFocus={!course && presentation !== "create"} value={name} error={fieldErrors.name} onChange={(event) => { setName(event.target.value); clearFieldError("name"); }} placeholder="Web Programlama" />
      <div className={"grid gap-4 sm:grid-cols-2"}>
        <Input name="code" label="Ders kodu" required value={code} maxLength={40} error={fieldErrors.code} onChange={(event) => { setCode(event.target.value); clearFieldError("code"); }} placeholder="WEB-101" />
        <Input name="branchCode" label="Şube kodu" value={branchCode} maxLength={40} error={fieldErrors.branchCode} onChange={(event) => { setBranchCode(event.target.value); clearFieldError("branchCode"); }} placeholder="Örn. 1" />
        {presentation === "create" && absenceField}
      </div>
    </div>
  );

  const ydoFields =
    attendanceMode !== "PREPARATORY" ? null : isYdoPhase(course?.ydoPhase) ? (
      <p className="mt-3 rounded-lg border border-outline-variant bg-surface-container-low px-3.5 py-2.5 text-sm text-on-surface-variant">
        <strong className="text-on-surface">{ydoPhaseLongLabel(course.ydoPhase)}</strong>
      </p>
    ) : (
      <div className="mt-4 grid gap-3 rounded-lg border border-outline-variant bg-surface-container-low/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-semibold text-on-surface">Hazırlık shuffle takibi</h4>
            <p className="mt-0.5 text-xs text-on-surface-variant">
              Shuffle&apos;ları istediğiniz sırayla açabilirsiniz. Sistem öğrenciyi en son önceki
              shuffle kaydından bulur; devamsızlık yıl boyunca birikir.
            </p>
          </div>
        </div>
        {course && (
          <label className="flex items-start gap-2 text-sm text-on-surface">
            <input
              type="checkbox"
              className="mt-1 size-4 accent-primary"
              checked={attachLegacyYdo}
              onChange={(event) => {
                setAttachLegacyYdo(event.target.checked);
                clearFieldError("ydo");
              }}
            />
            <span>Bu dersi YDO shuffle takibine bağla</span>
          </label>
        )}
        {(!course || attachLegacyYdo) && (
          <div className="grid gap-2">
            <label className="block font-label-sm text-label-sm text-on-surface">
              Shuffle listesi (yılda 4 shuffle)
              <select
                name="ydoPhase"
                value={ydoPhase}
                onChange={(event) => {
                  const nextPhase = Number(event.target.value) as YdoPhaseNumber;
                  setYdoPhase(nextPhase);
                  clearFieldError("ydo");
                }}
                className="mt-1.5 min-h-11 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-3 font-body-md text-body-md text-on-surface outline-none focus:border-ink focus:ring-4 focus:ring-ink/10"
              >
                {YDO_PHASES.map((option) => (
                  <option key={option.phase} value={option.phase}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            {fieldErrors.ydo && (
              <p className="font-body-sm text-body-sm text-error" role="alert">
                {fieldErrors.ydo}
              </p>
            )}
          </div>
        )}
      </div>
    );

  const historyNotice = course?._count?.attendanceSessions ? (
    <p className="mt-2 font-body-sm text-body-sm text-on-surface-variant">
      Yoklama geçmişi bulunduğu için ders türü değiştirilemez.
    </p>
  ) : null;

  const locationPicker = (
    <CourseLocationNetwork
      latitude={schoolLat}
      longitude={schoolLng}
      radiusMeters={allowedRadiusMeters}
      compact={presentation === "create"}
      onLocationChange={(latitude, longitude) => {
        setSchoolLat(roundCoordinate(latitude));
        setSchoolLng(roundCoordinate(longitude));
        clearFieldError("schoolLat");
        clearFieldError("schoolLng");
      }}
      onCampusSelect={() => {
        setAllowedIpRanges(CAMPUS_EDUROAM_CIDR);
        clearFieldError("allowedIpRanges");
      }}
      onIpAddressChange={(cidr) => {
        setAllowedIpRanges(cidr);
        setNetworkMode("REQUIRED");
        clearFieldError("allowedIpRanges");
      }}
    />
  );

  const accessControlFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block font-label-sm text-label-sm text-on-surface">
        Konum kontrolü
        <select
          value={locationMode}
          onChange={(event) => setLocationMode(event.target.value as VerificationMode)}
          className="mt-1.5 min-h-11 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-3 font-body-md text-body-md text-on-surface outline-none focus:border-ink focus:ring-4 focus:ring-ink/10"
        >
          <option value="REQUIRED">Açık</option>
          <option value="DISABLED">Kapalı</option>
        </select>
      </label>
      <label className="block font-label-sm text-label-sm text-on-surface">
        İnternet kontrolü
        <select
          value={networkMode}
          onChange={(event) => {
            const mode = event.target.value as VerificationMode;
            setNetworkMode(mode);
            if (mode === "REQUIRED" && !allowedIpRanges.trim() && findCampusLocationPreset(schoolLat, schoolLng)) {
              setAllowedIpRanges(CAMPUS_EDUROAM_CIDR);
            }
          }}
          className="mt-1.5 min-h-11 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-3 font-body-md text-body-md text-on-surface outline-none focus:border-ink focus:ring-4 focus:ring-ink/10"
        >
          <option value="REQUIRED">Açık</option>
          <option value="DISABLED">Kapalı</option>
        </select>
      </label>
    </div>
  );

  const hiddenLocationFields = locationMode === "DISABLED" ? (
    <>
      <input type="hidden" name="schoolLat" value={schoolLat} />
      <input type="hidden" name="schoolLng" value={schoolLng} />
      <input type="hidden" name="allowedRadiusMeters" value={allowedRadiusMeters} />
    </>
  ) : null;

  const coordinateFields = (
    <div className={presentation === "create" ? "grid gap-4 sm:grid-cols-3" : "grid gap-4 sm:grid-cols-2"}>
      <Input name="schoolLat" label="Okul enlemi" required type="number" step="0.0001" value={schoolLat} error={fieldErrors.schoolLat} onChange={(event) => { setSchoolLat(roundCoordinate(Number(event.target.value))); clearFieldError("schoolLat"); }} />
      <Input name="schoolLng" label="Okul boylamı" required type="number" step="0.0001" value={schoolLng} error={fieldErrors.schoolLng} onChange={(event) => { setSchoolLng(roundCoordinate(Number(event.target.value))); clearFieldError("schoolLng"); }} />
      {presentation === "create" && (
        <Input
          name="allowedRadiusMeters"
          label="Yoklama alanı (metre)"
          required
          type="number"
          min="10"
          max="2000"
          value={allowedRadiusMeters}
          error={fieldErrors.allowedRadiusMeters}
          onChange={(event) => {
            setAllowedRadiusMeters(Number(event.target.value));
            clearFieldError("allowedRadiusMeters");
          }}
        />
      )}
    </div>
  );

  const scheduleFields = (
    <div className={`grid gap-4 sm:grid-cols-2 ${presentation === "create" ? "" : attendanceMode === "PREPARATORY" ? "xl:grid-cols-3" : "lg:grid-cols-4"}`}>
      {presentation !== "create" && locationMode === "REQUIRED" && (
        <Input
          name="allowedRadiusMeters"
          label="Yoklama alanı (metre)"
          required
          type="number"
          min="10"
          max="2000"
          value={allowedRadiusMeters}
          error={fieldErrors.allowedRadiusMeters}
          hint="Seçilen noktanın çevresinde yoklama alınabilecek uzaklık. Haritada mavi alan olarak gösterilir."
          onChange={(event) => {
            setAllowedRadiusMeters(Number(event.target.value));
            clearFieldError("allowedRadiusMeters");
          }}
        />
      )}
      {attendanceMode === "STANDARD" && (
        <Input
          name="weeklySessionCount"
          label="Haftalık yoklama"
          required
          type="number"
          min="1"
          max="10"
          value={weeklyCount}
          error={fieldErrors.weeklySessionCount}
          onChange={(event) => { setWeeklyCount(Number(event.target.value)); clearFieldError("weeklySessionCount"); }}
        />
      )}
      {!course && attendanceMode === "PREPARATORY" ? (
        <input type="hidden" name="totalWeeks" value={plannedWeeks} />
      ) : (
        <Input
          name="totalWeeks"
          label="Toplam hafta"
          required
          type="number"
          min="1"
          max="52"
          value={totalWeeks}
          error={fieldErrors.totalWeeks}
          onChange={(event) => { setTotalWeeks(Number(event.target.value)); clearFieldError("totalWeeks"); }}
        />
      )}
      {presentation !== "create" && absenceField}
    </div>
  );

  const standardSchedule = attendanceMode === "STANDARD" ? (
    <div className={presentation === "create" ? "" : "rounded-lg border border-outline-variant bg-surface-container-low p-4"}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-label-md text-label-md text-on-surface">Ders günü ve saati</h3>
          <p className="mt-1 font-body-sm text-body-sm text-on-surface-variant">
            Derslerim ekranındaki günlük ders planında gösterilir.
          </p>
        </div>
        {scheduleSlots.length < 7 && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="gap-1.5"
            onClick={() => {
              setScheduleSlots((current) => [...current, { weekday: 0, startTime: "", endTime: "" }]);
              clearFieldError("scheduleSlots");
            }}
          >
            <MaterialIcon name="add" className="text-base" /> Gün / saat ekle
          </Button>
        )}
      </div>

      {scheduleSlots.length > 0 && (
        <div className="mt-3 space-y-2.5">
          {scheduleSlots.map((slot, index) => (
            <div
              key={index}
              className="grid gap-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest p-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
            >
              <label className="block font-label-sm text-label-sm text-on-surface">
                Gün
                <select
                  aria-label={`Ders günü ${index + 1}`}
                  value={slot.weekday}
                  onChange={(event) => {
                    const weekday = Number(event.target.value);
                    setScheduleSlots((current) =>
                      current.map((item, itemIndex) => (itemIndex === index ? { ...item, weekday } : item)),
                    );
                    clearFieldError("scheduleSlots");
                  }}
                  className="mt-1 min-h-10 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-2.5 font-body-md text-body-md text-on-surface outline-none focus:border-ink focus:ring-4 focus:ring-ink/10"
                >
                  <option value={0}>Gün seçin</option>
                  {SCHEDULE_WEEKDAYS.map((day) => (
                    <option key={day.weekday} value={day.weekday}>
                      {day.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block font-label-sm text-label-sm text-on-surface">
                Başlangıç
                <input
                  type="time"
                  aria-label={`Başlangıç saati ${index + 1}`}
                  value={slot.startTime}
                  onChange={(event) => {
                    const startTime = event.target.value;
                    setScheduleSlots((current) =>
                      current.map((item, itemIndex) => (itemIndex === index ? { ...item, startTime } : item)),
                    );
                    clearFieldError("scheduleSlots");
                  }}
                  className="mt-1 min-h-10 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-2.5 font-body-md text-body-md tabular-nums text-on-surface outline-none focus:border-ink focus:ring-4 focus:ring-ink/10"
                />
              </label>

              <label className="block font-label-sm text-label-sm text-on-surface">
                Bitiş <span className="font-normal text-on-surface-variant">(opsiyonel)</span>
                <input
                  type="time"
                  aria-label={`Bitiş saati ${index + 1}`}
                  value={slot.endTime}
                  onChange={(event) => {
                    const endTime = event.target.value;
                    setScheduleSlots((current) =>
                      current.map((item, itemIndex) => (itemIndex === index ? { ...item, endTime } : item)),
                    );
                    clearFieldError("scheduleSlots");
                  }}
                  className="mt-1 min-h-10 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-2.5 font-body-md text-body-md tabular-nums text-on-surface outline-none focus:border-ink focus:ring-4 focus:ring-ink/10"
                />
              </label>

              {(isEditing || scheduleSlots.length > 1) && (
                <button
                  type="button"
                  onClick={() => {
                    setScheduleSlots((current) => current.filter((_, itemIndex) => itemIndex !== index));
                    clearFieldError("scheduleSlots");
                  }}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-outline-variant px-2.5 text-on-surface-variant transition-colors hover:border-error/40 hover:bg-error-container/20 hover:text-error"
                  title="Bu gün/saat satırını kaldır"
                  aria-label={`Ders günü ${index + 1} satırını kaldır`}
                >
                  <MaterialIcon name="delete" className="text-lg" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {fieldErrors.scheduleSlots && (
        <p className="mt-2 font-body-sm text-body-sm text-error" role="alert">
          {fieldErrors.scheduleSlots}
        </p>
      )}
    </div>
  ) : null;

  const preparatorySchedule = attendanceMode === "PREPARATORY" ? (
    <div className={presentation === "create" ? "" : "rounded-lg border border-outline-variant bg-surface-container-low p-4"}>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="font-label-md text-label-md text-on-surface">Günlere göre ders sayısı</h3>
          <p className="mt-1 font-body-sm text-body-sm text-on-surface-variant">
            Her gün yapılacak toplam ders adedini girin. Ders olmayan günleri 0 bırakın.
          </p>
        </div>
        <p className="font-label-sm text-label-sm tabular-nums text-on-surface-variant">
          Haftalık toplam: <strong className="text-on-surface">{preparatoryWeeklyTotal} ders</strong>
        </p>
      </div>
      <div className="mt-4 divide-y divide-outline-variant overflow-hidden rounded-lg border border-outline-variant bg-surface-container-lowest">
        {WEEKDAYS.map(({ weekday, label }) => {
          const plan = preparatoryDayPlans.find((item) => item.weekday === weekday)!;
          return (
            <label key={weekday} className="flex min-h-14 items-center justify-between gap-4 px-4 py-2 text-on-surface">
              <span className="font-body-md text-body-md">{label}</span>
              <span className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="16"
                  inputMode="numeric"
                  aria-label={`${label} ders sayısı`}
                  value={plan.lessonCount}
                  onChange={(event) => {
                    const lessonCount = Math.max(0, Math.min(16, Number(event.target.value)));
                    setPreparatoryDayPlans((current) => current.map((item) =>
                      item.weekday === weekday ? { ...item, lessonCount } : item,
                    ));
                    clearFieldError("preparatoryDayPlans");
                  }}
                  className="min-h-10 w-20 rounded-[10px] border border-outline bg-surface-container-lowest px-3 text-center font-body-md text-body-md tabular-nums outline-none focus:border-ink focus:ring-4 focus:ring-ink/10"
                />
                <span className="w-10 font-body-sm text-body-sm text-on-surface-variant">ders</span>
              </span>
            </label>
          );
        })}
      </div>
      {fieldErrors.preparatoryDayPlans && (
        <p className="mt-2 font-body-sm text-body-sm text-error" role="alert">
          {fieldErrors.preparatoryDayPlans}
        </p>
      )}
    </div>
  ) : null;

  const networkFields = (
    <div className={presentation === "create" ? "" : "rounded-lg border border-outline-variant bg-surface-container-low p-4"}>
      <div>
        <div>
          <h3 className="font-label-md text-label-md text-on-surface">
            Okul interneti <span className="text-on-surface-variant">(eduroam ağı)</span>
          </h3>
          <p className="mt-1 font-body-sm text-body-sm text-on-surface-variant">
            İnternet kontrolü açıksa öğrenciler yoklama verebilmek için eduroam ağına bağlı olmalıdır.
          </p>
        </div>
      </div>
      <div className="mt-4">
        <Textarea
          name="allowedIpRanges"
          label="eduroam internet adresleri"
          required={ipRestrictionEnabled}
          rows={2}
          value={allowedIpRanges}
          error={fieldErrors.allowedIpRanges}
          onChange={(event) => { setAllowedIpRanges(event.target.value); clearFieldError("allowedIpRanges"); }}
          placeholder="BT biriminin verdiği IP aralığı"
        />
      </div>
    </div>
  );

  const verificationFields = (
    <details className="rounded-lg border border-outline-variant bg-surface-container-lowest p-4">
      <summary className="cursor-pointer text-sm font-semibold text-on-surface">
        Gelişmiş yoklama ayarları
      </summary>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {[
          { label: "Profil fotoğrafı", value: photoMode, setValue: setPhotoMode },
          { label: "Cihaz kontrolü", value: deviceMode, setValue: setDeviceMode },
        ].map(({ label, value, setValue }) => (
          <label key={label} className="block font-label-sm text-label-sm text-on-surface">
            {label}
            <select
              value={value}
              onChange={(event) => setValue(event.target.value as VerificationMode)}
              className="mt-1.5 min-h-11 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-3 font-body-md text-body-md"
            >
              <option value="REQUIRED">Zorunlu</option>
              <option value="DISABLED">Kapalı</option>
            </select>
          </label>
        ))}
        <Input
          name="maxLocationAccuracyMeters"
          label="En fazla konum sapması (metre)"
          type="number"
          min={10}
          max={5000}
          value={maxLocationAccuracyMeters}
          disabled={locationMode === "DISABLED"}
          error={fieldErrors.maxLocationAccuracyMeters}
          onChange={(event) => {
            setMaxLocationAccuracyMeters(event.target.value === "" ? "" : Number(event.target.value));
            clearFieldError("maxLocationAccuracyMeters");
          }}
        />
        <Input
          name="lateAfterMinutes"
          label="Geç katılım eşiği (dakika)"
          type="number"
          min={1}
          max={240}
          value={lateAfterMinutes}
          error={fieldErrors.lateAfterMinutes}
          onChange={(event) => {
            setLateAfterMinutes(event.target.value === "" ? "" : Number(event.target.value));
            clearFieldError("lateAfterMinutes");
          }}
        />
      </div>
    </details>
  );

  return (
    <form onSubmit={handleSubmit} noValidate className={presentation === "create" ? "grid" : "grid gap-4"}>
      {presentation === "create" && supplementaryContent && (
        <section id="new-course-students" className="scroll-mt-32 border-b border-outline-variant p-4 sm:p-5 lg:p-6">
          {supplementaryContent}
        </section>
      )}

      {presentation === "create" ? (
        <div className="grid gap-6 p-4 sm:p-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-10 lg:p-6">
          <section id="new-course-details" className="min-w-0 scroll-mt-32">
            <h3 className="text-[17px] font-bold text-on-surface">Ders bilgileri</h3>
            <div className="mt-4">{identityFields}</div>
            {historyNotice}
            {ydoFields}
            <div className="mt-6 border-t border-outline-variant pt-5">
              <h3 className="text-[17px] font-bold text-on-surface">Dönem planı</h3>
              <div className="mt-4">{scheduleFields}</div>
            </div>
            {standardSchedule && <div className="mt-5">{standardSchedule}</div>}
            {preparatorySchedule && <div className="mt-5">{preparatorySchedule}</div>}
          </section>

          <section id="new-course-location" className="min-w-0 scroll-mt-32 border-t border-outline-variant pt-6 lg:border-t-0 lg:pt-0">
            {accessControlFields}
            {hiddenLocationFields}
            {locationMode === "REQUIRED" && <div className="mt-5">{locationPicker}</div>}
            {locationMode === "REQUIRED" && <div className="mt-5">{coordinateFields}</div>}
            {networkMode === "REQUIRED" && <div className="mt-5">{networkFields}</div>}
          </section>
        </div>
      ) : (
        <>
          {identityFields}
          {historyNotice}
          {ydoFields}
          {accessControlFields}
          {hiddenLocationFields}
          {locationMode === "REQUIRED" && locationPicker}
          {locationMode === "REQUIRED" && coordinateFields}
          {scheduleFields}
          {standardSchedule}
          {preparatorySchedule}
          {networkMode === "REQUIRED" && networkFields}
          {verificationFields}
        </>
      )}

      {presentation !== "create" && supplementaryContent && (
        <section id="new-course-students" className="scroll-mt-32 border-t border-outline-variant p-4 sm:p-5 lg:p-6">
          {supplementaryContent}
        </section>
      )}

      {activeYdoPreview && attendanceMode === "PREPARATORY" && (
        <section ref={previewSectionRef} className="mx-4 mb-3 grid gap-2 rounded-lg border border-outline-variant p-4 sm:mx-5 lg:mx-6" aria-label="YDO aktarım önizlemesi">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-semibold text-on-surface">YDO devamsızlık aktarımı</h3>
            <span className="text-xs font-medium text-on-surface-variant">{ydoPhaseLongLabel(ydoPhase)}</span>
          </div>
          <p className="text-sm text-on-surface-variant">
            {activeYdoPreview.rows.length} öğrenci · {activeYdoPreview.invalid} hatalı satır · Yıllık hak:{" "}
            {limitValue ? `${limitValue} saat` : <strong className="font-semibold text-error">girilmedi, yukarıdan girin</strong>}
          </p>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="p-2">Öğrenci</th>
                  <th className="p-2">Önceki şube / shuffle</th>
                  <th className="p-2">Devreden</th>
                </tr>
              </thead>
              <tbody>
                {activeYdoPreview.rows.map((row) => (
                  <tr className="border-t border-outline-variant" key={row.rowNumber}>
                    <td className="p-2">{row.fullName} · {row.schoolNumber}</td>
                    <td className="p-2">{ydoTransferSource(row.transfer) || "—"}</td>
                    <td className="p-2">
                      {row.errors.length ? (
                        <span className="text-error">{row.errors.join(" ")}</span>
                      ) : isLaterShuffle ? (
                        <YdoCarryField
                          studentName={row.fullName}
                          transfer={row.transfer}
                          edit={activeYdoPreview.carryEdits[row.schoolNumber]}
                          disabled={pending}
                          onChange={(value) =>
                            setYdoPreview((current) => current && {
                              ...current,
                              carryEdits: setCarryEdit(current.carryEdits, row.schoolNumber, row.transfer, value),
                            })
                          }
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {message && (
        <div className={presentation === "create" ? "px-4 pb-4 sm:px-5 lg:px-6" : undefined}>
          <StatusMessage variant={message.variant === "success" ? "success" : "error"}>
            {message.text}
          </StatusMessage>
        </div>
      )}

      <div className={presentation === "create"
        ? "sticky bottom-0 z-10 flex flex-col gap-2.5 border-t border-outline-variant bg-surface-container-lowest/95 px-4 py-3 backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-5 lg:px-6"
        : "flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant pt-4"}
      >
        <p className={presentation === "create"
          ? "font-body-sm text-body-sm text-on-surface-variant"
          : "font-body-md text-body-md text-on-surface-variant"}
        >
          Planlanan toplam: <span className="font-semibold text-on-surface">{(attendanceMode === "PREPARATORY" ? preparatoryWeeklyTotal : weeklyCount) * plannedWeeks} {attendanceMode === "PREPARATORY" ? "ders" : "oturum"}</span>
        </p>
        <div className="flex items-center justify-end gap-2 sm:shrink-0">
          {presentation === "create" && onCancel && (
            <Button type="button" variant="secondary" onClick={onCancel}>
              Vazgeç
            </Button>
          )}
          <Button type="submit" disabled={pending || Boolean(attendanceMode === "PREPARATORY" && (activeYdoPreview?.invalid || carried.invalid))}>
            {pending
              ? enrollmentFile ? "Ders ve öğrenciler kaydediliyor…" : "Kaydediliyor…"
              : isEditing
                ? "Değişiklikleri kaydet"
                : enrollmentFile
                  ? attendanceMode === "PREPARATORY" && !activeYdoPreview
                    ? "YDO aktarımını önizle"
                    : "Ders ve öğrencileri oluştur"
                  : "Dersi oluştur"}
          </Button>
        </div>
      </div>
    </form>
  );
}
