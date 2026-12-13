import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Button({
  tone = "ghost",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "brass" | "ghost" | "danger" }) {
  const tones = {
    brass: "bg-brass text-brass-ink",
    ghost: "bg-surface-2 text-fg border border-line",
    danger: "bg-down text-bg",
  }[tone];
  return (
    <button
      className={`min-h-11 rounded-lg px-3 text-sm font-medium disabled:opacity-50 ${tones} ${className}`}
      {...props}
    />
  );
}

export function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-surface p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <h2 className="font-serif text-xl text-fg">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface-2 p-3">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-lg font-medium tabular-nums text-fg">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}
