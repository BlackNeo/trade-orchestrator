import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export function TermTable({
  head,
  children,
  className,
}: {
  head: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-x-auto rounded-lg border bg-card",
        className,
      )}
    >
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {head}
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </div>
  );
}

export function TermHead({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <TableHead
      className={cn(
        "h-9 border-b border-border/80 bg-muted/50 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.13em] text-dim whitespace-nowrap",
        className,
      )}
    >
      {children}
    </TableHead>
  );
}

export function TermCell({
  children,
  className,
  onClick,
  colSpan,
}: {
  children: ReactNode;
  className?: string;
  onClick?: React.MouseEventHandler<HTMLTableCellElement>;
  colSpan?: number;
}) {
  return (
    <TableCell
      onClick={onClick}
      colSpan={colSpan}
      className={cn(
        "px-3 py-2 font-mono text-[12.5px] tabular-nums whitespace-nowrap",
        className,
      )}
    >
      {children}
    </TableCell>
  );
}

export function TermRow({
  children,
  onClick,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <TableRow
      onClick={onClick}
      className={cn(
        "border-b border-border/60 last:border-0 hover:bg-accent/40",
        onClick && "cursor-pointer",
        className,
      )}
    >
      {children}
    </TableRow>
  );
}
