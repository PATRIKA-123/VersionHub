import { useState } from "react";
import { Check, Copy, ShieldCheck, ArrowUpDown } from "lucide-react";

/** 7-character monospace commit hash chip with copy button */
export function HashChip({ hash, onClick }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(hash);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-[#0D111D] px-2 py-0.5 font-mono text-xs text-slate-300">
      <button
        onClick={onClick}
        className="hover:text-indigo-300 transition"
        title={`Open commit ${hash}`}
      >
        {hash}
      </button>
      <button
        onClick={handleCopy}
        className="text-slate-500 hover:text-teal-400 transition"
        aria-label={`Copy commit ID ${hash}`}
      >
        {copied ? <Check className="h-3 w-3 text-teal-400" /> : <Copy className="h-3 w-3" />}
      </button>
    </span>
  );
}

/** Teal verified badge (always paired with icon + label) */
export function VerifiedBadge({ label = "verified 4m ago" }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/30 bg-teal-500/10 px-2.5 py-0.5 text-xs font-medium text-teal-300">
      <ShieldCheck className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}

/** Sync pill showing ahead/behind state */
export function SyncPill({ label = "ahead 2, behind 1" }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-300">
      <ArrowUpDown className="h-3 w-3" />
      {label}
    </span>
  );
}

/** Small repository integrity health strip */
export function HealthStrip({ label = "verified 4m ago", status = "ok" }) {
  const styles =
    status === "ok"
      ? "bg-teal-500/10 text-teal-300 border-teal-500/20"
      : "bg-amber-500/10 text-amber-300 border-amber-500/20";

  return (
    <div className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${styles}`}>
      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
    </div>
  );
}

/** Circular user avatar with initials/identicon fallback */
export function Avatar({ name, initials, color = "from-indigo-500 to-cyan-500", size = "md" }) {
  const dims = size === "sm" ? "h-6 w-6 text-[10px]" : size === "lg" ? "h-10 w-10 text-sm" : "h-8 w-8 text-xs";
  return (
    <div
      title={name}
      className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold text-white ring-1 ring-white/15 ${dims} ${color}`}
    >
      {initials || name?.slice(0, 2).toUpperCase()}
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
    <div className="rounded-xl border border-slate-800 bg-[#090C15] overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-3 py-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
          {title}
        </span>
        <button
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-teal-400" />
              <span className="text-teal-300">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-slate-200">
        {text}
      </pre>
    </div>
  );
}
