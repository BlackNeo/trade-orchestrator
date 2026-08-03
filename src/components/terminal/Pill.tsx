import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export type PillTone = "ok" | "warn" | "danger" | "muted" | "ink";

const toneStyles: Record<PillTone, string> = {
  ok: "border-ok/30 bg-ok/10 text-ok",
  warn: "border-warn/30 bg-warn/10 text-warn",
  danger: "border-danger/30 bg-danger/10 text-danger",
  muted: "border-border bg-muted text-dim",
  ink: "border-ink/15 bg-ink/5 text-ink",
};

const dotStyles: Record<PillTone, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  danger: "bg-danger",
  muted: "bg-muted-foreground/50",
  ink: "bg-ink",
};

export function Pill({
  tone = "muted",
  children,
  pulse = false,
  className,
}: {
  tone?: PillTone;
  children: ReactNode;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em]",
        toneStyles[tone],
        className,
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          dotStyles[tone],
          pulse && "animate-pulse",
        )}
      />
      {children}
    </span>
  );
}
