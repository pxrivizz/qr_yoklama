import { cn } from "@/lib/cn";

type LiveIndicatorProps = {
  className?: string;
  label?: string;
};

export function LiveIndicator({ className, label = "Canlı" }: LiveIndicatorProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full bg-success-container px-2.5 py-1 text-xs font-semibold text-success",
        className,
      )}
      role="status"
    >
      {label}
    </span>
  );
}
