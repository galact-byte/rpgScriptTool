import type { PropsWithChildren, ReactNode } from "react";
import { cn } from "@/lib/utils";

type AppShellProps = PropsWithChildren<{
  header?: ReactNode;
  className?: string;
  mainClassName?: string;
}>;

export function AppShell({ header, children, className, mainClassName }: AppShellProps) {
  return (
    <div className={cn("flex h-full min-h-0 flex-col bg-background text-foreground", className)}>
      {header && (
        <header className="sticky top-0 z-30 shrink-0 border-b border-border bg-card/85 px-4 py-3 backdrop-blur-md sm:px-5">
          {header}
        </header>
      )}
      <main className={cn("min-h-0 flex-1 overflow-auto", mainClassName)}>{children}</main>
    </div>
  );
}
