import { useState } from "react";
import { Check, Copy, ShieldCheck, ArrowUpDown } from "lucide-react";

/** Short monospace commit hash chip with copy button */
export function HashChip({ hash = "", onClick }) {
  const [copied, setCopied] = useState(false);
  const displayHash = hash.length > 12 ? hash.slice(0, 7) : hash;

  const handleCopy = (e) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(hash);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs text-slate-700">
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="transition hover:text-violet-700"
          title={`Open commit ${hash}`}
        >
          {displayHash}
        </button>
      ) : (
        <span title={hash}>{displayHash}</span>
      )}
      <button
        type="button"
        onClick={handleCopy}
        className="text-slate-400 transition hover:text-emerald-600"
        aria-label={`Copy commit ID ${hash}`}
      >
        {copied ? (
          <Check className="h-3 w-3 text-emerald-600" />
        ) : (
          <Copy className="h-3 w-3" />
        )}
      </button>
    </span>
  );
}

/** Verified integrity badge */
export function VerifiedBadge({ label = "verified" }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
      <ShieldCheck className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}

/** Sync status pill */
export function SyncPill({ label }) {
  if (!label) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700">
      <ArrowUpDown className="h-3 w-3" />
      {label}
    </span>
  );
}

/** Repository integrity health strip */
export function HealthStrip({ label = "Integrity verified", status = "ok" }) {
  const styles =
    status === "ok"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : "border-amber-200 bg-amber-50 text-amber-800";

  return (
    <div
      className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${styles}`}
    >
      <ShieldCheck className="h-4 w-4 shrink-0" />
      <span>{label}</span>
    </div>
  );
}

/** Circular user avatar with initials fallback */
export function Avatar({
  name = "VH",
  initials,
  color = "from-violet-600 to-sky-500",
  size = "md",
}) {
  const dims =
    size === "sm"
      ? "h-6 w-6 text-[10px]"
      : size === "lg"
      ? "h-10 w-10 text-sm"
      : "h-8 w-8 text-xs";
  const fallback =
    initials ||
    name
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") ||
    "VH";

  return (
    <div
      title={name}
      className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold text-white ring-2 ring-white shadow-sm ${dims} ${color}`}
    >
      {fallback}
    </div>
  );
}

/** Copyable terminal command snippet */
export function TerminalSnippet({ title, commands }) {
  const [copied, setCopied] = useState(false);
  const text = Array.isArray(commands) ? commands.join("\n") : commands;

  const handleCopy = () => {
    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
          {title}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span className="text-emerald-300">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-slate-100">
        {text}
      </pre>
    </div>
  );
}
