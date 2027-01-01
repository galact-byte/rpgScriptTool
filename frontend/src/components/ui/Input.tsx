import { cn } from "@/lib/utils";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-9 w-full rounded-xl border border-input bg-card px-3 text-sm text-foreground outline-none transition",
        "placeholder:text-muted-foreground",
        "focus:border-primary focus:ring-2 focus:ring-ring",
        className
      )}
      {...props}
    />
  );
}

type OptionItem = {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
};

function nodeToText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(nodeToText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeToText(node.props.children);
  return "";
}

function extractOptions(children: ReactNode, group?: string): OptionItem[] {
  const result: OptionItem[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === "option") {
      const props = child.props as { value?: string | number; disabled?: boolean; children?: ReactNode };
      const label = nodeToText(props.children).trim();
      const val = props.value !== undefined ? String(props.value) : label;
      result.push({ value: val, label: label || val, disabled: !!props.disabled, group });
    } else if (child.type === "optgroup") {
      const props = child.props as { label?: string; children?: ReactNode };
      result.push(...extractOptions(props.children, props.label));
    } else {
      const props = child.props as { children?: ReactNode };
      if (props?.children) {
        result.push(...extractOptions(props.children, group));
      }
    }
  });
  return result;
}

export type CustomSelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  searchable?: boolean;
  searchPlaceholder?: string;
};

export function Select({
  className,
  children,
  value,
  defaultValue,
  onChange,
  disabled,
  searchable,
  searchPlaceholder = "搜索选项…",
  "aria-label": ariaLabel,
  title,
  id,
}: CustomSelectProps) {
  const options = useMemo(() => extractOptions(children), [children]);
  const [internalVal, setInternalVal] = useState(() =>
    defaultValue !== undefined ? String(defaultValue) : options[0]?.value ?? ""
  );
  const currentValue = value !== undefined ? String(value) : internalVal;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    openUp: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const showSearch = searchable ?? options.length > 10;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)
    );
  }, [options, query]);

  const selectedOption = options.find((o) => o.value === currentValue);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const desired = Math.min(320, Math.max(160, options.length * 36 + (showSearch ? 52 : 16)));
    const openUp = spaceBelow < Math.min(desired, 220) && spaceAbove > spaceBelow;
    const maxHeight = Math.max(140, Math.min(320, openUp ? spaceAbove - 8 : spaceBelow - 8));
    const width = Math.min(window.innerWidth - 16, Math.max(rect.width, 160));
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
    const top = openUp ? rect.top - 6 : rect.bottom + 6;
    setMenuStyle({ top, left, width, maxHeight, openUp });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const onResize = () => updatePosition();
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      updatePosition();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, options.length, showSearch]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIdx(-1);
      return;
    }
    const idx = filtered.findIndex((o) => o.value === currentValue && !o.disabled);
    setActiveIdx(idx >= 0 ? idx : filtered.findIndex((o) => !o.disabled));
    const timer = window.setTimeout(() => {
      if (showSearch) searchRef.current?.focus();
      menuRef.current?.querySelector<HTMLElement>('[data-selected="true"]')?.scrollIntoView({
        block: "nearest",
      });
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const commit = (val: string) => {
    if (value === undefined) setInternalVal(val);
    setOpen(false);
    if (onChange && val !== currentValue) {
      const synthetic = {
        target: { value: val },
        currentTarget: { value: val },
      } as ChangeEvent<HTMLSelectElement>;
      onChange(synthetic);
    }
    triggerRef.current?.focus();
  };

  const handleKeyNav = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!filtered.length) return;
      let next = activeIdx;
      for (let i = 0; i < filtered.length; i++) {
        next = (next + 1) % filtered.length;
        if (!filtered[next].disabled) {
          setActiveIdx(next);
          menuRef.current?.querySelectorAll<HTMLElement>("[data-opt-idx]")[next]?.scrollIntoView({
            block: "nearest",
          });
          break;
        }
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!filtered.length) return;
      let next = activeIdx < 0 ? 0 : activeIdx;
      for (let i = 0; i < filtered.length; i++) {
        next = (next - 1 + filtered.length) % filtered.length;
        if (!filtered[next].disabled) {
          setActiveIdx(next);
          menuRef.current?.querySelectorAll<HTMLElement>("[data-opt-idx]")[next]?.scrollIntoView({
            block: "nearest",
          });
          break;
        }
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[activeIdx];
      if (target && !target.disabled) commit(target.value);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        title={title || selectedOption?.label}
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleKeyNav}
        className={cn(
          "group inline-flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-input bg-card px-3 text-left text-sm font-medium text-foreground outline-none transition-all",
          "hover:border-primary/45 hover:bg-muted/35",
          open && "border-primary ring-2 ring-ring",
          "focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
      >
        <span className="min-w-0 flex-1 truncate">
          {selectedOption ? selectedOption.label : currentValue || "请选择"}
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:text-foreground",
            open && "rotate-180 text-primary"
          )}
        />
      </button>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && menuStyle && (
              <motion.div
                ref={menuRef}
                role="listbox"
                aria-label={ariaLabel || "下拉选项"}
                initial={{ opacity: 0, y: menuStyle.openUp ? 6 : -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: menuStyle.openUp ? 4 : -4, scale: 0.98 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  position: "fixed",
                  left: menuStyle.left,
                  top: menuStyle.openUp ? undefined : menuStyle.top,
                  bottom: menuStyle.openUp ? window.innerHeight - menuStyle.top : undefined,
                  width: menuStyle.width,
                  zIndex: 120,
                  boxShadow: "var(--shadow-float)",
                }}
                className="flex flex-col overflow-hidden rounded-xl border border-border bg-card/98 text-foreground backdrop-blur-xl"
                onKeyDown={handleKeyNav}
              >
                {showSearch && (
                  <div className="flex items-center gap-2 border-b border-border/80 bg-muted/40 px-2.5 py-2">
                    <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <input
                      ref={searchRef}
                      className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
                      placeholder={searchPlaceholder}
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setActiveIdx(0);
                      }}
                    />
                    {query && (
                      <button
                        type="button"
                        className="cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
                        aria-label="清空搜索"
                        onClick={() => setQuery("")}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

                <div
                  className="overflow-y-auto p-1.5"
                  style={{ maxHeight: menuStyle.maxHeight }}
                >
                  {filtered.length === 0 ? (
                    <div className="py-6 text-center text-xs text-muted-foreground">
                      没有匹配的选项
                    </div>
                  ) : (
                    filtered.map((opt, idx) => {
                      const isSelected = opt.value === currentValue;
                      const isActive = idx === activeIdx;
                      return (
                        <button
                          key={`${opt.value}-${idx}`}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          data-selected={isSelected ? "true" : undefined}
                          data-opt-idx={idx}
                          disabled={opt.disabled}
                          onMouseEnter={() => !opt.disabled && setActiveIdx(idx)}
                          onClick={() => !opt.disabled && commit(opt.value)}
                          className={cn(
                            "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors",
                            isSelected
                              ? "bg-accent font-semibold text-accent-foreground"
                              : isActive
                                ? "bg-muted text-foreground"
                                : "text-foreground hover:bg-muted/80",
                            opt.disabled && "cursor-not-allowed opacity-45 hover:bg-transparent"
                          )}
                        >
                          <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                          {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
