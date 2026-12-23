import { YDO_CARRIED_HOURS_MAX } from "./absence";

/** Excel önizlemesinde bir öğrencinin önceki shuffle'lardan gelen bilgisi. */
export type YdoTransferPreview = {
  /** Geçerli devreden saat: elle girilmişse o değer, yoksa sistemin hesabı. Kayıt yoksa null. */
  hours: number | null;
  /** Sistemin hesabı; kayıt yoksa null. */
  systemHours: number | null;
  branch: string | null;
  fromPhase: number | null;
  warning: string | null;
};

/** Öğrenci numarası → kutudaki metin. Yalnızca hocanın değiştirdiği satırlar bulunur. */
export type YdoCarryEdits = Record<string, string>;

type CarryRow = { schoolNumber: string; errors: string[]; transfer?: YdoTransferPreview };

export function carryFieldState(transfer: YdoTransferPreview | undefined, edit: string | undefined) {
  const initial = String(transfer?.hours ?? 0);
  const system = String(transfer?.systemHours ?? 0);
  const value = edit ?? initial;
  const valid = /^\d{1,4}$/.test(value) && Number(value) <= YDO_CARRIED_HOURS_MAX;
  const isManual = !valid || Number(value) !== Number(system);
  return { initial, system, value, valid, isManual };
}

/** Başlangıç değerine dönen satır düzenlenmemiş sayılır. */
export function setCarryEdit(
  edits: YdoCarryEdits,
  schoolNumber: string,
  transfer: YdoTransferPreview | undefined,
  value: string,
): YdoCarryEdits {
  const next = { ...edits };
  if (value === String(transfer?.hours ?? 0)) delete next[schoolNumber];
  else next[schoolNumber] = value;
  return next;
}

/** Sunucuya gönderilecek değişiklikler; null: sistem değerine dön. */
export function carryEntries(rows: CarryRow[], edits: YdoCarryEdits) {
  const entries: Record<string, number | null> = {};
  let invalid = 0;
  for (const row of rows) {
    const edit = edits[row.schoolNumber];
    if (edit === undefined || row.errors.length > 0) continue;
    const state = carryFieldState(row.transfer, edit);
    if (!state.valid) invalid += 1;
    else entries[row.schoolNumber] = state.isManual ? Number(state.value) : null;
  }
  return { entries, invalid };
}
