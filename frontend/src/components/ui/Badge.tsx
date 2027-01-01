import { cn } from "@/lib/utils";
import type { PropsWithChildren } from "react";

export function Badge({
  className,
  children,
}: PropsWithChildren<{ className?: string }>) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium tracking-tight",
        className
      )}
    >
      {children}
    </span>
  );
}
