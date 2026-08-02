import type { ReactNode } from "react";

export function SectionHeading({
  marker,
  title,
  right,
  className,
}: {
  marker: string;
  title: string;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-4 ${className ?? ""}`}
    >
      <h2 className="flex items-baseline gap-2 text-[13px] font-semibold uppercase tracking-[0.14em] text-ink">
        <span className="text-ok">{marker}</span>
        <span>{title}</span>
      </h2>
      {right}
    </div>
  );
}
