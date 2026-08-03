import { cn } from "@/lib/utils";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";

interface StatProps {
  label: string;
  value: string;
  delta?: string;
  /** when false, positive delta renders as "bad" (red). */
  deltaGoodWhenPositive?: boolean;
  icon?: ReactNode;
  hint?: string;
  className?: string;
}

export function Stat({
  label,
  value,
  delta,
  deltaGoodWhenPositive = true,
  icon,
  hint,
  className,
}: StatProps) {
  const positive = (delta ?? "").startsWith("+");
  const good = deltaGoodWhenPositive ? positive : !positive;
  return (
    <div
      className={cn(
        "relative rounded-lg border bg-card p-3.5 font-mono transition-colors hover:border-ok/40",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-dim">
          {label}
        </span>
        {icon && <span className="text-dim">{icon}</span>}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="font-semibold tabular-nums tracking-tight text-foreground font-mono text-xl">
          {value}
        </span>
        {delta && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums",
              good ? "text-ok" : "text-danger",
            )}
          >
            {positive ? (
              <ArrowUpRight className="size-3" />
            ) : (
              <ArrowDownRight className="size-3" />
            )}
            {delta}
          </span>
        )}
      </div>
      {hint && <p className="mt-1 text-[11px] text-dim">{hint}</p>}
    </div>
  );
}
