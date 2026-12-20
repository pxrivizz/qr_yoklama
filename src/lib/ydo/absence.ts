/** Her dönemde iki shuffle listesi vardır: 1. shuffle okul başındaki ilk liste, 2. shuffle 8 hafta sonrası. */
export const YDO_PHASES = [
  { phase: 1, label: "1. Shuffle · Dönem başı (İlk liste)", shortLabel: "1. Shuffle" },
  { phase: 2, label: "2. Shuffle · Dönem başından 8 hafta sonra", shortLabel: "2. Shuffle" },
] as const;

export const YDO_SHUFFLE_WEEKS = 8;

/** Ders formuna aktarılan aktif dönem bilgisi; tarihler YYYY-MM-DD. */
export type YdoActivePeriod = {
  name: string;
  startsOn: string;
  endsOn: string;
};
export const YDO_LAST_PHASE = YDO_PHASES.length;
const DAY_MS = 86_400_000;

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

export function ydoWeekNumber(phase: number, starts: Date, sessionDate: Date) {
  const elapsedDays = Math.floor((sessionDate.getTime() - starts.getTime()) / DAY_MS);
  return (phase - 1) * YDO_SHUFFLE_WEEKS + Math.floor(elapsedDays / 7) + 1;
}

/** Tarihe (UTC gün) hafta ekler; YYYY-MM-DD de kabul eder. */
export function addYdoWeeks<T extends Date | string>(date: T, weeks: number): T {
  const next = new Date(typeof date === "string" ? `${date}T00:00:00.000Z` : date);
  next.setUTCDate(next.getUTCDate() + weeks * 7);
  return (typeof date === "string" ? next.toISOString().slice(0, 10) : next) as T;
}

/** Shuffle listesinin kaç hafta süreceği (bitiş tarihi hariç). */
export function ydoBlockWeeks(starts: Date, endsBefore: Date) {
  return Math.max(1, Math.ceil((endsBefore.getTime() - starts.getTime()) / (7 * DAY_MS)));
}

/** Seçilen hafta numarası bu shuffle listesinin dilimine düşüyor mu? Son liste dönem sonuna kadar sürer. */
export function isYdoWeekInPhase(phase: number, week: number) {
  return week > (phase - 1) * YDO_SHUFFLE_WEEKS && (phase >= YDO_LAST_PHASE || week <= phase * YDO_SHUFFLE_WEEKS);
}

function utcDay(value: Date | string) {
  return typeof value === "string" ? new Date(`${value.slice(0, 10)}T00:00:00.000Z`) : value;
}

/**
 * Shuffle listesinin tarih aralığı; tek doğru kaynak dönem tarihleridir.
 * 1. shuffle dönem başından 2. shuffle'a kadar, 2. shuffle dönem başı + 8 haftadan dönem sonuna kadar sürer.
 * `endsBefore` hariçtir (dönemin son günü dahil olsun diye ertesi gün).
 */
export function ydoBlockRange(period: { startsOn: Date | string; endsOn: Date | string }, phase: number) {
  const periodStarts = utcDay(period.startsOn);
  const periodEndsBefore = new Date(utcDay(period.endsOn));
  periodEndsBefore.setUTCDate(periodEndsBefore.getUTCDate() + 1);
  const phaseStart = (n: number) => {
    const date = addYdoWeeks(periodStarts, (n - 1) * YDO_SHUFFLE_WEEKS);
    return date < periodEndsBefore ? date : periodEndsBefore;
  };
  const startsOn = phaseStart(phase);
  const endsBefore = phase >= YDO_LAST_PHASE ? periodEndsBefore : phaseStart(phase + 1);
  return { startsOn, endsBefore, weeks: ydoBlockWeeks(startsOn, endsBefore), isEmpty: startsOn >= endsBefore };
}
