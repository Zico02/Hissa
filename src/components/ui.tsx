import type { SessionStatus } from "@/lib/balance";

export function Avatar({ name, src, size = 44 }: { name: string; src?: string | null; size?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
  if (src) return <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand-soft font-bold text-brand-dark" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {initials || "?"}
    </span>
  );
}

const STATUS_STYLE: Record<SessionStatus, string> = {
  pending: "bg-gold-soft text-gold",
  scheduled: "bg-brand-soft text-brand-dark",
  done: "bg-[#e7f7ec] text-[#12703a]",
  no_show: "bg-clay-soft text-clay",
  cancelled_student: "bg-sand text-muted",
  cancelled_teacher: "bg-sand text-muted",
};
export function StatusChip({ status, label }: { status: SessionStatus; label: string }) {
  return <span className={`chip ${STATUS_STYLE[status]}`}>{label}</span>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-muted">{children}</p>;
}

export function Notice({ tone = "gold", children }: { tone?: "gold" | "clay" | "brand"; children: React.ReactNode }) {
  const c = tone === "clay" ? "bg-clay-soft text-clay" : tone === "brand" ? "bg-brand-soft text-brand-dark" : "bg-gold-soft text-[#7a5a16]";
  return <div className={`rounded-2xl px-4 py-3 text-sm ${c}`}>{children}</div>;
}

export function WaIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.5 15.3L2 22l4.9-1.4A10 10 0 1 0 12 2Zm-3.2 5.5h1.1l1 2.4-.8 1.1c.8 1.400 1.800 2.400 3.200 3.100l1.100-.9 2.300 1v1.100c0 .7-.9 1.400-1.900 1.400-3.800 0-7.700-3.900-7.700-7.600 0-.9.800-1.600 1.700-1.600Z" />
    </svg>
  );
}
