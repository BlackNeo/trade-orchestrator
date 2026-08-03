import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface TermWindowProps {
  title: string;
  children: ReactNode;
  className?: string;
  accent?: "green" | "amber";
  right?: ReactNode;
}

/** Terminal-style window: hairline chrome, title bar with dots + path. */
export function TermWindow({
  title,
  children,
  className,
  accent = "green",
  right,
}: TermWindowProps) {
  const dot = accent === "amber" ? "bg-warn" : "bg-ok";
  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border bg-card shadow-[0_1px_2px_rgba(28,27,24,0.05)]",
        className,
      )}
    >
      <div className="flex items-center gap-3 border-b bg-muted/60 px-3 py-2">
        <div className="flex gap-1.5">
          <span className="size-2.5 rounded-full border border-ok/40 bg-ok/70" />
          <span className="size-2.5 rounded-full border border-warn/40 bg-warn/60" />
          <span className="size-2.5 rounded-full border border-border bg-muted-foreground/30" />
        </div>
        <span className="truncate font-mono text-[11px] font-medium text-dim">
          {title}
        </span>
        <span className={cn("ml-auto size-1.5 rounded-full", dot)} />
        {right}
      </div>
      {children}
    </div>
  );
}
