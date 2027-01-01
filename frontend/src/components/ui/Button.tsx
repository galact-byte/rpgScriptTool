import { cn } from "@/lib/utils";
import type { ButtonHTMLAttributes, PropsWithChildren } from "react";

type Variant = "default" | "secondary" | "outline" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  default:
    "bg-primary text-primary-foreground hover:bg-primary-hover shadow-[0_1px_0_rgba(255,255,255,0.2)_inset,0_4px_14px_-4px_rgba(245,165,36,0.45)] active:translate-y-[0.5px]",
  secondary:
    "bg-secondary text-secondary-foreground hover:bg-secondary-hover border border-transparent",
  outline:
    "border border-border bg-card/80 text-foreground hover:bg-muted hover:border-[var(--border-strong)]",
  ghost:
    "text-muted-foreground hover:text-foreground hover:bg-muted/80",
  danger:
    "bg-destructive text-destructive-foreground hover:opacity-90 shadow-sm",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-xs rounded-lg",
  md: "h-9 px-3.5 text-sm rounded-lg",
  lg: "h-10 px-5 text-sm rounded-xl",
};

export function Button({
  className,
  variant = "default",
  size = "md",
  children,
  ...props
}: PropsWithChildren<
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }
>) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-1.5 font-medium transition-all duration-150 disabled:pointer-events-none disabled:opacity-45",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
