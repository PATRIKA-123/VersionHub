import { useState } from "react";
import { Check, Copy, ShieldCheck, ArrowUpDown, AlertTriangle, X } from "lucide-react";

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
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 font-mono text-xs text-slate-300">
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="transition hover:text-violet-300"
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
        className="text-slate-400 transition hover:text-emerald-400"
        aria-label={`Copy commit ID ${hash}`}
      >
        {copied ? (
          <Check className="h-3 w-3 text-emerald-400" />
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
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
      <ShieldCheck className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}

/** Sync status pill */
export function SyncPill({ label }) {
  if (!label) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 py-1 text-xs font-medium text-violet-300">
      <ArrowUpDown className="h-3 w-3" />
      {label}
    </span>
  );
}

/** Repository integrity health strip */
export function HealthStrip({ label = "Integrity verified", status = "ok" }) {
  const styles =
    status === "ok"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
      : "border-amber-500/30 bg-amber-500/10 text-amber-300";

  return (
    <div
      className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${styles}`}
    >
      <ShieldCheck className="h-4 w-4 shrink-0" />
      <span>{label}</span>
    </div>
  );
}

/** Circular user avatar with image or initials fallback */
export function Avatar({
  name = "VH",
  initials,
  avatarUrl = "",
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

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        title={name}
        className={`shrink-0 rounded-full object-cover ring-2 ring-slate-700/80 shadow-sm ${dims}`}
      />
    );
  }

  return (
    <div
      title={name}
      className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold text-white ring-2 ring-slate-800 shadow-sm ${dims} ${color}`}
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
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#060911]">
      <div className="flex items-center justify-between border-b border-slate-800/80 bg-slate-900/70 px-3.5 py-2">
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
      <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-slate-200">
        {text}
      </pre>
    </div>
  );
}

/** Consistent status pill */
export function StatusBadge({ status = "OPEN" }) {
  const norm = String(status).toUpperCase();
  const cls =
    norm === "MERGED"
      ? "border-violet-500/30 bg-violet-500/15 text-violet-300"
      : norm === "CLOSED"
      ? "border-rose-500/30 bg-rose-500/15 text-rose-300"
      : "border-emerald-500/30 bg-emerald-500/15 text-emerald-300";

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${cls}`}
    >
      {norm}
    </span>
  );
}

/** Reusable EmptyState card */
export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 p-10 text-center">
      {Icon && (
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-400 ring-1 ring-violet-500/20">
          <Icon className="h-5 w-5" />
        </div>
      )}
      <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
      {description && (
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Accessible confirmation dialog */
export function ConfirmDialog({
  open,
  title = "Confirm action",
  description = "",
  confirmLabel = "Confirm",
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-slate-700/70 bg-[#0d1322] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                danger
                  ? "bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/30"
                  : "bg-violet-500/15 text-violet-400 ring-1 ring-violet-500/30"
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-100">{title}</h3>
              {description && (
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {description}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-60 ${
              danger
                ? "bg-rose-600 hover:bg-rose-500"
                : "bg-violet-600 hover:bg-violet-500"
            }`}
          >
            {loading ? "Working..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
