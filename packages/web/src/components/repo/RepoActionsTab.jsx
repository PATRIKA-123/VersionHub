import { useCallback, useEffect, useState } from "react";
import { useOutletContext, useParams } from "react-router-dom";
import {
  Play,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { repoApi } from "../../lib/api";
import { getServerOrigin, getSocket } from "../../lib/socket";
import { EmptyState, TerminalSnippet } from "../ui/DesignSystem";

function RunIcon({ status }) {
  if (status === "success") return <CheckCircle2 className="h-4 w-4 text-emerald-400" />;
  if (status === "failure" || status === "error") return <XCircle className="h-4 w-4 text-rose-400" />;
  if (status === "in_progress") return <Loader2 className="h-4 w-4 animate-spin text-sky-400" />;
  return <Clock className="h-4 w-4 text-amber-400" />;
}

export default function RepoActionsTab() {
  const { owner = "", repo = "" } = useParams();
  const { repository = null, branches = [], currentUser = null } = useOutletContext() || {};
  const [runs, setRuns] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [selectedRun, setSelectedRun] = useState(null);
  const [branch, setBranch] = useState(repository?.defaultBranch || "main");
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [error, setError] = useState("");

  const loadRuns = useCallback(async () => {
    try {
      const { data } = await repoApi.runs(owner, repo);
      const list = data?.runs ?? [];
      setRuns(list);
      setStatuses(data?.statuses ?? []);
      if (list.length > 0) {
        setSelectedRun((prev) =>
          prev ? list.find((r) => r.id === prev.id) || list[0] : list[0]
        );
      }
    } catch (err) {
      setError(err.response?.data?.error || "Failed to load CI runs.");
    } finally {
      setLoading(false);
    }
  }, [owner, repo]);

  useEffect(() => {
    let active = true;
    repoApi
      .runs(owner, repo)
      .then(({ data }) => {
        if (!active) return;
        const list = data?.runs ?? [];
        setRuns(list);
        setStatuses(data?.statuses ?? []);
        if (list.length > 0) {
          setSelectedRun((prev) =>
            prev ? list.find((r) => r.id === prev.id) || list[0] : list[0]
          );
        }
        setError("");
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.error || "Failed to load CI runs.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [owner, repo]);

  useEffect(() => {
    const socket = getSocket();
    const onCiUpdate = ({ run } = {}) => {
      if (!run) return;
      setRuns((prev) => {
        const exists = prev.some((r) => r.id === run.id);
        return exists ? prev.map((r) => (r.id === run.id ? run : r)) : [run, ...prev];
      });
      setSelectedRun((prev) => (!prev || prev.id === run.id ? run : prev));
    };
    const onStatus = () => loadRuns();
    socket.on("ci:update", onCiUpdate);
    socket.on("ci:status", onStatus);
    return () => {
      socket.off("ci:update", onCiUpdate);
      socket.off("ci:status", onStatus);
    };
  }, [loadRuns]);

  const handleTrigger = async () => {
    setTriggering(true);
    setError("");
    try {
      const { data } = await repoApi.triggerRun(owner, repo, { branch });
      if (data?.run) {
        setRuns((prev) => [data.run, ...prev]);
        setSelectedRun(data.run);
      }
    } catch (err) {
      setError(err.response?.data?.error || "Failed to trigger CI checks.");
    } finally {
      setTriggering(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div>
          <h2 className="text-sm font-bold text-white">CI/CD Runs &amp; Status Checks</h2>
          <p className="text-xs text-slate-400">
            Built-in safe checks run automatically on push (Git fsck, conflict markers, JSON validation), plus external runners can report statuses with a <code className="font-mono text-violet-300">workflow</code> PAT.
          </p>
        </div>
        {currentUser && (
          <div className="flex items-center gap-2">
            <select
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-white"
            >
              {(branches.length ? branches : [{ name: branch }]).map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={triggering}
              onClick={handleTrigger}
              className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {triggering ? "Running..." : "Run checks"}
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {loading ? (
        <div className="glass-panel rounded-2xl p-8 text-center text-xs text-slate-400">
          Loading workflow runs...
        </div>
      ) : runs.length === 0 ? (
        <EmptyState
          icon={Play}
          title="No workflow runs yet"
          description="Push a commit via Git or click 'Run checks' above to execute built-in verification."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="glass-panel divide-y divide-slate-800/80 overflow-hidden rounded-2xl lg:col-span-5">
            {runs.map((run) => (
              <button
                key={run.id}
                type="button"
                onClick={() => setSelectedRun(run)}
                className={`flex w-full items-start gap-3 px-4 py-3.5 text-left text-xs transition ${
                  selectedRun?.id === run.id
                    ? "bg-violet-500/10 border-l-2 border-violet-500"
                    : "hover:bg-slate-800/40"
                }`}
              >
                <RunIcon status={run.status} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-100">
                    #{run.id} · {run.name}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                    {run.branch} @ {run.commitHash.slice(0, 7)} · {run.trigger}
                  </p>
                </div>
              </button>
            ))}
          </div>

          <div className="glass-panel space-y-4 rounded-2xl p-5 lg:col-span-7">
            {selectedRun && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <RunIcon status={selectedRun.status} />
                    <h3 className="text-sm font-bold text-white">
                      Run #{selectedRun.id} ({selectedRun.status})
                    </h3>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">
                    {selectedRun.commitHash.slice(0, 12)}
                  </span>
                </div>

                <div className="space-y-2">
                  {(selectedRun.steps ?? []).map((step) => (
                    <div
                      key={step.name}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2 text-xs"
                    >
                      <span className="flex items-center gap-2 text-slate-200">
                        <RunIcon status={step.status} />
                        {step.name}
                      </span>
                      <span className="font-mono text-[10px] uppercase text-slate-400">
                        {step.status}
                      </span>
                    </div>
                  ))}
                </div>

                <pre className="max-h-72 overflow-auto rounded-xl border border-slate-800 bg-[#060911] p-3.5 font-mono text-[11px] leading-relaxed text-slate-300">
                  {selectedRun.logs || "No logs recorded."}
                </pre>
              </>
            )}
          </div>
        </div>
      )}

      {statuses.length > 0 && (
        <div className="glass-panel space-y-2 rounded-2xl p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Recent commit statuses
          </h3>
          <div className="divide-y divide-slate-800/80 text-xs">
            {statuses.slice(0, 6).map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-2 text-slate-200">
                  <RunIcon status={s.state} />
                  <span className="font-mono font-semibold">{s.context}</span>
                  <span className="text-slate-400">{s.description}</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {s.commitHash.slice(0, 7)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <TerminalSnippet
        title="Report status from an external CI runner"
        commands={[
          `curl -X POST "${getServerOrigin()}/api/repos/${owner}/${repo}/statuses/<commitHash>" \\`,
          `  -H "Authorization: Bearer $VH_TOKEN" \\`,
          `  -H "Content-Type: application/json" \\`,
          `  -d '{"context":"ci/tests","state":"success","description":"All tests passed"}'`,
        ]}
      />
    </div>
  );
}
