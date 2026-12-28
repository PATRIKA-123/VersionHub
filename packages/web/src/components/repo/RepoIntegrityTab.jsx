import { useCallback, useEffect, useState } from "react";
import { useOutletContext, useParams } from "react-router-dom";
import { ShieldCheck, RefreshCw, AlertTriangle, CheckCircle2 } from "lucide-react";
import { repoApi } from "../../lib/api";
import { HealthStrip, TerminalSnippet } from "../ui/DesignSystem";

export default function RepoIntegrityTab() {
  const { owner = "", repo = "" } = useParams();
  const { repository = null } = useOutletContext() || {};
  const fetchKey = `${owner}/${repo}`;

  const [state, setState] = useState({
    key: "",
    data: null,
    error: "",
  });
  const [refreshing, setRefreshing] = useState(false);

  const loading = state.key !== fetchKey;
  const report = loading ? null : state.data;
  const error = loading ? "" : state.error;

  const runCheck = useCallback(
    (activeRef = { current: true }) => {
      repoApi
        .integrity(owner, repo)
        .then(({ data }) => {
          if (!activeRef.current) return;
          setState({ key: fetchKey, data, error: "" });
        })
        .catch((err) => {
          if (!activeRef.current) return;
          setState({
            key: fetchKey,
            data: null,
            error:
              err.response?.data?.error || "Failed to run integrity check.",
          });
        })
        .finally(() => {
          if (activeRef.current) setRefreshing(false);
        });
    },
    [fetchKey, owner, repo]
  );

  const handleManualCheck = () => {
    setRefreshing(true);
    runCheck({ current: true });
  };

  useEffect(() => {
    const activeRef = { current: true };
    runCheck(activeRef);
    return () => {
      activeRef.current = false;
    };
  }, [runCheck]);

  const issues = report?.issues ?? [];

  return (
    <div className="space-y-5">
      <div className="glass-panel space-y-4 rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                report?.ok === false
                  ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30"
                  : "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
              }`}
            >
              {report?.ok === false ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <ShieldCheck className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                SHA-256 object integrity
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Server-side checksum verification for all stored blobs, trees,
                commits, and branch refs in{" "}
                <code className="font-mono text-violet-300">
                  {owner}/{repo}
                </code>
                .
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading || refreshing}
            onClick={handleManualCheck}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-violet-500/50 hover:text-white disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            {refreshing ? "Checking..." : "Re-run check"}
          </button>
        </div>

        {error ? (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
            {error}
          </p>
        ) : loading ? (
          <p className="text-xs text-slate-400">Verifying stored objects...</p>
        ) : (
          <>
            <HealthStrip
              label={
                report?.ok
                  ? `Integrity verified: ${report.verifiedCount}/${report.objectCount} object(s) valid across ${report.branchCount} branch(es)`
                  : `Integrity check found ${issues.length} issue(s)`
              }
              status={report?.ok ? "ok" : "warn"}
            />

            <div className="grid gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Objects checked
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-white">
                  {report?.objectCount ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Verified SHA-256
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-emerald-400">
                  {report?.verifiedCount ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Last checked
                </p>
                <p className="mt-1 text-xs font-medium text-slate-300">
                  {report?.checkedAt
                    ? new Date(report.checkedAt).toLocaleString()
                    : "—"}
                </p>
              </div>
            </div>

            {issues.length > 0 && (
              <ul className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                {issues.map((issue, idx) => (
                  <li key={`${issue.type}-${idx}`} className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <span>{issue.message}</span>
                  </li>
                ))}
              </ul>
            )}

            {report?.ok && (
              <p className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                No missing refs or corrupted objects detected.
              </p>
            )}
          </>
        )}

        <TerminalSnippet
          title="Run local integrity check with CLI"
          commands={[
            "vh fsck",
            `vh pull ${owner}/${repo} ${repository?.defaultBranch || "main"}`,
          ]}
        />
      </div>
    </div>
  );
}
