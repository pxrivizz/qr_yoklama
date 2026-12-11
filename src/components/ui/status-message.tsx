import { cn } from "@/lib/cn";
import { MaterialIcon } from "@/components/ui/icons";

const variants = {
  info: {
    container: "border-blue-200/90 bg-blue-50/80 text-blue-950",
    icon: "bg-blue-100 text-blue-700",
    name: "info",
  },
  success: {
    container: "border-emerald-200/90 bg-emerald-50/80 text-emerald-950",
    icon: "bg-emerald-100 text-emerald-700",
    name: "check_circle",
  },
  error: {
    container: "border-red-200/90 bg-red-50/80 text-red-950",
    icon: "bg-red-100 text-red-700",
    name: "error",
  },
  warning: {
    container: "border-amber-200/90 bg-amber-50/80 text-amber-950",
    icon: "bg-amber-100 text-amber-700",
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
          ? "items-center gap-2 rounded-lg p-2.5 text-sm leading-5"
          : "items-start gap-3 rounded-xl p-3.5 font-body-md text-body-md",
        styles.container,
        className,
      )}
      role={variant === "error" ? "alert" : "status"}
      aria-atomic="true"
    >
      <span
        className={cn(
          "grid shrink-0 place-items-center",
          isCompact ? "size-7 rounded-md" : "size-9 rounded-lg",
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
