import { cn } from "@/lib/cn";

type CardProps = React.ComponentProps<"div">;

export function Card({ className, children, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-[20px] border border-line bg-surface-container-lowest",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
