/**
 * YDO yılı dört shuffle'dan oluşur. 0. Shuffle yılı başlatır; sonraki shuffle'lar öğrencileri
 * en son önceki kayıtlarından aktarır. Shuffle'lar istenen sırayla açılabilir, tarihi ve dönemi
 * yoktur. Yıllık devamsızlık hakkı her shuffle'da girilebilir; sistemde varsa dolu gelir.
 */
export const YDO_PHASES = [
  { phase: 0, label: "0. Shuffle (Yıl Başlangıcı)", shortLabel: "0. Shuffle" },
  { phase: 1, label: "1. Shuffle", shortLabel: "1. Shuffle" },
  { phase: 2, label: "2. Shuffle", shortLabel: "2. Shuffle" },
  { phase: 3, label: "3. Shuffle", shortLabel: "3. Shuffle" },
] as const;

export const YDO_FIRST_PHASE = 0;
export const YDO_LAST_PHASE = 3;
/** Yıllık devamsızlık hakkı (saat) için izin verilen aralık. */
export const YDO_YEARLY_LIMIT_MIN = 1;
export const YDO_YEARLY_LIMIT_MAX = 500;
/** Elle girilebilen en yüksek devreden saat. */
export const YDO_CARRIED_HOURS_MAX = 5_000;

export type YdoPhaseNumber = (typeof YDO_PHASES)[number]["phase"];

/** 0. Shuffle da YDO'dur: `ydoPhase` için doğruluk kontrolü yerine bunu kullanın. */
export function isYdoPhase(phase: number | null | undefined): phase is number {
  return phase !== null && phase !== undefined;
}

export function ydoPhaseLabel(phase: number | null | undefined) {
  return YDO_PHASES.find((item) => item.phase === phase)?.shortLabel ?? `${phase}. Shuffle`;
}

export function ydoPhaseLongLabel(phase: number | null | undefined) {
  return YDO_PHASES.find((item) => item.phase === phase)?.label ?? `${phase}. Shuffle`;
}

type YdoAbsence = {
  ydoCarriedHours?: number | null;
  ydoCarriedOverride?: number | null;
  ydoLocalAdjustment?: number;
};

/**
 * carried: önceki shuffle'lardan gelen saat, local: bu shuffle'daki saat,
 * total: yıllık toplam devamsızlık.
 */
export function ydoAbsenceTotals(recordedAbsences: number, enrollment: YdoAbsence) {
  const carried = enrollment.ydoCarriedOverride ?? enrollment.ydoCarriedHours ?? 0;
  const local = Math.max(0, recordedAbsences + (enrollment.ydoLocalAdjustment ?? 0));
  return { carried, local, total: carried + local };
}

/** Listedeki öğrencilerin sistemdeki yıllık hakları: en yaygın hak ve dağılım. */
export function summarizeYearlyLimits(limits: Array<number | null | undefined>) {
  const counts = new Map<number, number>();
  for (const limit of limits) {
    if (limit != null) counts.set(limit, (counts.get(limit) ?? 0) + 1);
  }
  const distribution = [...counts]
    .map(([limit, count]) => ({ limit, count }))
    .sort((a, b) => b.count - a.count || b.limit - a.limit);
  return { suggested: distribution[0]?.limit ?? null, distribution };
}

/** YDO dersinin yıllık hak rozeti. */
export function ydoLimitLabel(course: { mandatoryAlertLimit: number | null; ydoLimitInherited: boolean }) {
  if (course.mandatoryAlertLimit === null) return "Yıllık hak önceki shuffle'dan gelir";
  return course.ydoLimitInherited
    ? `Yıllık hak önceki shuffle'dan gelir; kaydı olmayanlara ${course.mandatoryAlertLimit} ders saati`
    : `Yıllık devamsızlık hakkı: ${course.mandatoryAlertLimit} ders saati`;
}
