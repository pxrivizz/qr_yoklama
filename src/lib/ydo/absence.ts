export const YDO_PHASES = [
  { phase: 1, label: "1. Etap · Dönem başı (İlk liste)", shortLabel: "1. Etap" },
  { phase: 2, label: "2. Etap · 1. Shuffle sonrası", shortLabel: "2. Etap (1. Shuffle)" },
  { phase: 3, label: "3. Etap · 2. Shuffle sonrası", shortLabel: "3. Etap (2. Shuffle)" },
] as const;

export type YdoPhaseNumber = (typeof YDO_PHASES)[number]["phase"];

export function ydoPhaseLabel(phase: number | null | undefined) {
  return YDO_PHASES.find((item) => item.phase === phase)?.shortLabel ?? `${phase}. Etap`;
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

export function ydoWeekNumber(phase: number, starts: Date, sessionDate: Date) {
  const elapsedDays = Math.floor((sessionDate.getTime() - starts.getTime()) / 86_400_000);
  return (phase - 1) * 8 + Math.floor(elapsedDays / 7) + 1;
}
