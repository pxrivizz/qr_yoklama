import { cn } from "@/lib/cn";

const variants = {
  primary:
    "rounded-[10px] bg-primary text-on-primary font-semibold hover:bg-primary-container transition-colors shadow-none",
  accent:
    "rounded-[10px] bg-accent text-on-accent font-semibold hover:bg-accent-hover transition-colors shadow-none",
  secondary:
    "rounded-[10px] border border-line bg-surface-container-lowest text-on-surface font-semibold hover:border-outline-variant hover:bg-surface-container-low transition-colors shadow-none",
  ghost:
    "rounded-[10px] text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors",
  danger:
    "rounded-[10px] text-error hover:text-error hover:bg-error-container/60 transition-colors",
  critical:
    "rounded-[10px] bg-error text-on-error font-semibold hover:bg-on-error-container transition-colors shadow-none",
} as const;

const sizes = {
  sm: "min-h-9 px-3 py-1.5 text-xs",
  md: "min-h-11 px-4 py-2 text-sm",
  lg: "min-h-12 px-5 py-2.5 text-[15px]",
} as const;

type ButtonProps = React.ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 press-scale",
        "disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        sizes[size],
        className,
      )}
      disabled={disabled}
      {...props}
    />
  );
}

type ButtonLinkProps = React.ComponentProps<"a"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ButtonLinkProps) {
  return (
    <a
      className={cn(
        "inline-flex items-center justify-center gap-2 press-scale",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}
