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
      <div className="space-y-4 rounded-2xl border border-white/80 bg-white/75 p-6 shadow-sm backdrop-blur-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                report?.ok === false
                  ? "bg-amber-100 text-amber-700"
                  : "bg-emerald-100 text-emerald-700"
              }`}
            >
              {report?.ok === false ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <ShieldCheck className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                SHA-256 object integrity
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Server-side checksum verification for all stored blobs, trees,
                commits, and branch refs in{" "}
                <code className="font-mono text-violet-700">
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-violet-400 hover:text-violet-700 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            {refreshing ? "Checking..." : "Re-run check"}
          </button>
        </div>

        {error ? (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
            {error}
          </p>
        ) : loading ? (
          <p className="text-xs text-slate-500">Verifying stored objects...</p>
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

            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Objects checked
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                  {report?.objectCount ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Verified SHA-256
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-emerald-700">
                  {report?.verifiedCount ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Last checked
                </p>
                <p className="mt-1 text-xs font-medium text-slate-700">
                  {report?.checkedAt
                    ? new Date(report.checkedAt).toLocaleString()
                    : "—"}
                </p>
              </div>
            </div>

            {issues.length > 0 && (
              <ul className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
                {issues.map((issue, idx) => (
                  <li key={`${issue.type}-${idx}`} className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                    <span>{issue.message}</span>
                  </li>
                ))}
              </ul>
            )}

            {report?.ok && (
              <p className="inline-flex items-center gap-1.5 text-xs text-emerald-700">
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
