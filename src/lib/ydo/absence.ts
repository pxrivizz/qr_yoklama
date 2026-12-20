/** Her dönemde iki shuffle listesi vardır: 1. shuffle ilk liste, 2. shuffle öğrencilerin karıştırıldığı ikinci liste. Tarih tutulmaz. */
export const YDO_PHASES = [
  { phase: 1, label: "1. Shuffle · İlk liste", shortLabel: "1. Shuffle" },
  { phase: 2, label: "2. Shuffle · İkinci liste", shortLabel: "2. Shuffle" },
] as const;

/** Ders formuna aktarılan aktif dönem bilgisi. */
export type YdoActivePeriod = {
  name: string;
};
export const YDO_LAST_PHASE = YDO_PHASES.length;

export type YdoPhaseNumber = (typeof YDO_PHASES)[number]["phase"];

export function ydoPhaseLabel(phase: number | null | undefined) {
  return YDO_PHASES.find((item) => item.phase === phase)?.shortLabel ?? `${phase}. Shuffle`;
}

type YdoAbsence = {
  ydoCarriedHours?: number | null;
  ydoCarriedOverride?: number | null;
  ydoLocalAdjustment?: number;
};

export function ydoAbsenceTotals(recordedAbsences: number, enrollment: YdoAbsence) {
  const carried = enrollment.ydoCarriedOverride ?? enrollment.ydoCarriedHours ?? 0;
  const local = Math.max(0, recordedAbsences + (enrollment.ydoLocalAdjustment ?? 0));
  return { carried, local, total: carried + local };
}
