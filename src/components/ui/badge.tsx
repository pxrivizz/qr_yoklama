import { cn } from "@/lib/cn";

const variants = {
  default: "bg-surface-container text-on-surface-variant",
  info: "bg-surface-container text-on-surface",
  code: "bg-surface-container font-mono text-on-surface",
  live: "bg-success-container text-success",
  success: "bg-success-container text-success",
  warning: "bg-warning-container text-warning",
  error: "bg-error-container text-error",
  critical: "bg-error text-on-error",
} as const;

type BadgeProps = {
  variant?: keyof typeof variants;
  className?: string;
  children: React.ReactNode;
};

export function Badge({ variant = "default", className, children }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold",
        variants[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

type StatusDotBadgeProps = {
  label: string;
  className?: string;
};

export function StatusDotBadge({
  label,
  className,
}: StatusDotBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full bg-surface-container px-2.5 py-1 text-xs font-semibold text-on-surface-variant",
        className,
      )}
    >
      {label}
    </span>
  );
}
