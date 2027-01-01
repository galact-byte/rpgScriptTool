import { cn } from "@/lib/utils";
import type { PropsWithChildren } from "react";

export function Card({
  className,
  children,
}: PropsWithChildren<{ className?: string }>) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-card text-card-foreground transition-colors",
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
    <div className={cn("flex items-center justify-between gap-2 px-5 pb-2.5 pt-4", className)}>
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
}: PropsWithChildren<{ className?: string }>) {
  return (
    <h3 className={cn("text-sm font-semibold tracking-tight text-card-foreground", className)}>
      {children}
    </h3>
  );
}

export function CardContent({
  className,
  children,
}: PropsWithChildren<{ className?: string }>) {
  return <div className={cn("px-5 pb-5", className)}>{children}</div>;
}
