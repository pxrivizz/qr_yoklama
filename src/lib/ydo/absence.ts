/**
 * YDO yılı dört shuffle'dan oluşur. 0. Shuffle yılı başlatır ve yıllık devamsızlık hakkı
 * orada girilir; sonraki shuffle'lar öğrencileri bir öncekinden aktararak dolar.
 * Shuffle'ların tarihi ve dönemi yoktur.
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
