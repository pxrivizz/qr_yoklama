import { cn } from "@/lib/cn";
import type { AbsenceLimitLevel } from "@/lib/attendance/absence-limit";

type AbsenceLimitMeterProps = {
  absenceCount: number;
  limit: number;
  level: Exclude<AbsenceLimitLevel, "none">;
  isFailed: boolean;
  className?: string;
  compact?: boolean;
};

const stages = [
  { level: "safe", label: "Güvenli", color: "bg-success", muted: "bg-line" },
  { level: "warning", label: "Dikkat", color: "bg-warning", muted: "bg-line" },
  { level: "danger", label: "Kritik", color: "bg-error", muted: "bg-line" },
] as const;

export function AbsenceLimitMeter({
  absenceCount,
  limit,
  level,
  isFailed,
  className,
  compact = false,
}: AbsenceLimitMeterProps) {
  const activeIndex = stages.findIndex((stage) => stage.level === level);
  const activeColor = isFailed ? "bg-error" : stages[activeIndex]?.color ?? "bg-success";
  // Kartlarda her devamsızlık hakkı bir dilim; sınır çok büyükse orantılı tek çubuk.
  const segmentCount = limit > 0 && limit <= 10 ? limit : 0;
  const remaining = Math.max(0, limit - absenceCount);
  const statusText = isFailed
    ? "Devamsızlıktan kaldınız"
    : remaining === 1
      ? "Son 1 hakkınız kaldı"
      : `${remaining} devamsızlık hakkınız kaldı`;

  return (
    <div
      className={cn(
        !compact && "rounded-2xl border border-line bg-surface-container-lowest p-4",
        className,
      )}
      aria-label={`Devamsızlık durumu: ${stages[activeIndex]?.label ?? "Bilinmiyor"}. ${absenceCount}/${limit}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className={cn("font-semibold text-on-surface", compact ? "text-xs" : "text-sm")}>
          {statusText}
        </p>
        <span className="shrink-0 text-xs font-semibold tabular-nums text-on-surface-variant">
          {absenceCount}/{limit}
        </span>
      </div>

      {compact ? (
        <div className="mt-2 flex items-center gap-1" aria-hidden="true">
          {segmentCount > 0 ? (
            Array.from({ length: segmentCount }, (_, index) => (
              <span
                key={index}
                className={cn("h-1.5 flex-1 rounded-full", index < absenceCount ? activeColor : "bg-line")}
              />
            ))
          ) : (
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
              <span
                className={cn("block h-full rounded-full", activeColor)}
                style={{ width: `${Math.min(100, limit > 0 ? (absenceCount / limit) * 100 : 0)}%` }}
              />
            </span>
          )}
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-3 gap-1.5" aria-hidden="true">
          {stages.map((stage, index) => (
            <span
              key={stage.level}
              className={cn(
                "h-2 rounded-full transition-colors",
                index <= activeIndex ? stage.color : stage.muted,
              )}
            />
          ))}
        </div>
      )}

      {!compact && (
        <div className="mt-2 grid grid-cols-3 gap-1.5 text-[11px] font-medium">
          {stages.map((stage, index) => (
            <span
              key={stage.level}
              className={cn(
                index === 0 && "text-left",
                index === 1 && "text-center",
                index === 2 && "text-right",
                index === activeIndex ? "text-on-surface" : "text-on-surface-variant",
              )}
            >
              {stage.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
