import { cn } from "@/lib/cn";

type InputProps = React.ComponentProps<"input"> & {
  label?: string;
  hint?: string;
  error?: string;
};

export function Input({ label, hint, error, className, id, "aria-describedby": ariaDescribedBy, ...props }: InputProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, "-");
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [ariaDescribedBy, hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <label htmlFor={inputId} className="flex flex-col text-[13px] font-semibold text-on-surface">
      {label && <span>{label}</span>}
      <input
        id={inputId}
        className={cn(
          "mt-1.5 min-h-11 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-3 py-2 font-body-md text-base text-on-surface placeholder:text-on-surface-variant sm:text-body-md",
          "outline-none transition-[border-color,box-shadow] duration-150 focus:border-ink focus:ring-4 focus:ring-ink/10",
          error && "border-error focus:border-error focus:ring-error/20",
          className,
        )}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...props}
      />
      {hint && <span id={hintId} className="mt-1 text-xs font-normal text-on-surface-variant">{hint}</span>}
      {error && <span id={errorId} className="mt-1 text-xs font-medium text-error">{error}</span>}
    </label>
  );
}

type TextareaProps = React.ComponentProps<"textarea"> & {
  label?: string;
  hint?: string;
  error?: string;
};

export function Textarea({ label, hint, error, className, id, "aria-describedby": ariaDescribedBy, ...props }: TextareaProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, "-");
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [ariaDescribedBy, hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <label htmlFor={inputId} className="flex flex-col text-[13px] font-semibold text-on-surface">
      {label && <span>{label}</span>}
      <textarea
        id={inputId}
        className={cn(
          "mt-1.5 w-full rounded-[10px] border border-outline bg-surface-container-lowest px-3 py-2 font-body-md text-base text-on-surface placeholder:text-on-surface-variant sm:text-body-md",
          "outline-none transition-[border-color,box-shadow] duration-150 focus:border-ink focus:ring-4 focus:ring-ink/10",
          error && "border-error focus:border-error focus:ring-error/20",
          className,
        )}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...props}
      />
      {hint && <span id={hintId} className="mt-1 text-xs font-normal text-on-surface-variant">{hint}</span>}
      {error && <span id={errorId} className="mt-1 text-xs font-medium text-error">{error}</span>}
    </label>
  );
}
