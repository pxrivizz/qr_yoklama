import { cn } from "@/lib/cn";
import { MaterialIcon } from "@/components/ui/icons";

const variants = {
  info: {
    container: "border-line bg-surface-container-low text-on-surface",
    icon: "bg-surface-container-high text-on-surface",
    name: "info",
  },
  success: {
    container: "border-success-line bg-success-container text-on-success-container",
    icon: "bg-success-strong text-success",
    name: "check_circle",
  },
  error: {
    container: "border-error-line bg-error-container text-on-error-container",
    icon: "bg-error-strong text-error",
    name: "error",
  },
  warning: {
    container: "border-warning-line bg-warning-container text-on-warning-container",
    icon: "bg-warning-line text-warning",
    name: "warning",
  },
} as const;

type StatusMessageProps = {
  variant?: keyof typeof variants;
  size?: "default" | "compact";
  title?: string;
  icon?: string;
  children: React.ReactNode;
  className?: string;
};

export function StatusMessage({
  variant = "info",
  size = "default",
  title,
  icon,
  children,
  className,
}: StatusMessageProps) {
  const styles = variants[variant];
  const isCompact = size === "compact";

  return (
    <div
      className={cn(
        "flex border",
        isCompact
          ? "items-center gap-2 rounded-[10px] p-2.5 text-sm leading-5"
          : "items-start gap-3 rounded-2xl p-4 font-body-md text-body-md",
        styles.container,
        className,
      )}
      role={variant === "error" ? "alert" : "status"}
      aria-atomic="true"
    >
      <span
        className={cn(
          "grid shrink-0 place-items-center",
          isCompact ? "size-7 rounded-lg" : "size-9 rounded-[10px]",
          styles.icon,
        )}
        aria-hidden="true"
      >
        <MaterialIcon name={icon ?? styles.name} className={isCompact ? "text-lg" : "text-xl"} />
      </span>
      <div className={cn("min-w-0 flex-1", !isCompact && "pt-0.5")}>
        {title && <p className="font-semibold leading-5">{title}</p>}
        <div className={cn("leading-5", title && "mt-0.5 text-sm opacity-80")}>
          {children}
        </div>
      </div>
    </div>
  );
}
