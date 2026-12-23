"use client";

import { carryFieldState, type YdoTransferPreview } from "@/lib/ydo/carry-edits";
import { isYdoPhase, YDO_CARRIED_HOURS_MAX, ydoPhaseLabel } from "@/lib/ydo/absence";

/** Öğrencinin saatlerinin geldiği önceki şube ve shuffle. */
export function ydoTransferSource(transfer: YdoTransferPreview | undefined) {
  return [
    transfer?.branch ? `Şube ${transfer.branch}` : null,
    isYdoPhase(transfer?.fromPhase) ? ydoPhaseLabel(transfer.fromPhase) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Excel önizlemesinde devreden saat: sistem değeri dolu gelir, hoca değiştirirse onunki geçerlidir. */
export function YdoCarryField({
  studentName,
  transfer,
  edit,
  readOnly = false,
  disabled = false,
  onChange,
}: {
  studentName: string;
  transfer: YdoTransferPreview | undefined;
  edit: string | undefined;
  readOnly?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const { system, value, valid, isManual } = carryFieldState(transfer, edit);

  return (
    <div className="grid justify-items-start gap-1">
      <div className="flex flex-wrap items-center gap-2">
        {readOnly ? (
          <span className="tabular-nums">{value} saat</span>
        ) : (
          <label className="inline-flex items-center gap-1.5">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={YDO_CARRIED_HOURS_MAX}
              step={1}
              value={value}
              disabled={disabled}
              aria-label={`${studentName} devreden devamsızlık (saat)`}
              aria-invalid={!valid}
              onChange={(event) => onChange(event.target.value)}
              // Ders formunun içinde Enter bütün formu göndermesin.
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
              className={`min-h-10 w-20 rounded-[10px] border bg-surface-container-lowest px-2.5 text-center tabular-nums outline-none focus:ring-4 focus:ring-ink/10 ${
                valid ? "border-outline focus:border-ink" : "border-error"
              }`}
            />
            <span className="text-on-surface-variant">saat</span>
          </label>
        )}
        {transfer?.warning && (
          <span className="inline-flex rounded-md bg-warning-container px-2 py-0.5 text-xs font-medium text-on-warning-container">
            {transfer.warning}
          </span>
        )}
      </div>
      {!valid ? (
        <span className="text-xs text-error" role="alert">0 ile {YDO_CARRIED_HOURS_MAX} arasında tam sayı girin.</span>
      ) : isManual ? (
        <span className="text-xs text-on-surface-variant">Elle girildi · sistem: {system}</span>
      ) : null}
      {isManual && !readOnly && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(system)}
          aria-label={`${studentName} için sistem değerine dön`}
          className="text-xs font-semibold text-on-surface underline underline-offset-2 disabled:opacity-50"
        >
          Sistem değerine dön
        </button>
      )}
    </div>
  );
}
