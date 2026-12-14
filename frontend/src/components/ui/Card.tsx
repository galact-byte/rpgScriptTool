import { cn } from "@/lib/utils";
import type { PropsWithChildren } from "react";

export function Card({
  className,
  children,
}: PropsWithChildren<{ className?: string }>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card text-card-foreground shadow-sm",
        className
      )}
      style={{ boxShadow: "var(--shadow-card)" }}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
}: PropsWithChildren<{ className?: string }>) {
  return (
    <div className={cn("flex items-center justify-between gap-2 px-4 pb-2 pt-4", className)}>
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
}: PropsWithChildren<{ className?: string }>) {
  return (
    <h3 className={cn("text-sm font-semibold text-card-foreground", className)}>{children}</h3>
  );
}

export function CardContent({
  className,
  children,
}: PropsWithChildren<{ className?: string }>) {
  return <div className={cn("px-4 pb-4", className)}>{children}</div>;
}
