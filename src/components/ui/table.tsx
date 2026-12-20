import { cn } from "@/lib/cn";

type TableProps = {
  className?: string;
  children: React.ReactNode;
  ariaLabel?: string;
};

export function Table({ className, children, ariaLabel = "Tablo" }: TableProps) {
  return (
    <div
      role="region"
      aria-label={ariaLabel}
      tabIndex={0}
      className={cn("overflow-x-auto overscroll-x-contain focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary", className)}
    >
      <table className="w-full text-left">{children}</table>
    </div>
  );
}

export function TableHead({ children }: { children: React.ReactNode }) {
  return (
    <thead>
      <tr className="border-b border-line-soft">
        {children}
      </tr>
    </thead>
  );
}

export function TableBody({ children }: { children: React.ReactNode }) {
  return <tbody>{children}</tbody>;
}

export function Th({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <th
      className={cn(
        "px-6 py-3 text-xs font-semibold text-on-surface-variant",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <td className={cn("px-6 py-3.5 text-sm", className)}>
      {children}
    </td>
  );
}

export function TableRow({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <tr
      className={cn(
        "group border-b border-line-soft last:border-b-0 transition-colors duration-150 hover:bg-surface-container-low",
        className,
      )}
    >
      {children}
    </tr>
  );
}
