import { useState } from "react";
import { useOutletContext, useParams } from "react-router-dom";
import { GitBranch, Plus, AlertCircle } from "lucide-react";
import { repoApi } from "../../lib/api";
import { HashChip } from "../ui/DesignSystem";

export default function RepoBranchesTab() {
  const { owner = "", repo = "" } = useParams();
  const { repository = null, branches = [], refreshRepo } =
    useOutletContext() || {};

  const [name, setName] = useState("");
  const [fromBranch, setFromBranch] = useState(
    repository?.defaultBranch || "main"
  );
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const handleCreate = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setCreating(true);
    setError("");
    try {
      await repoApi.createBranch(owner, repo, {
        name: trimmed,
        fromBranch: fromBranch || repository?.defaultBranch || "main",
      });
      setName("");
      refreshRepo?.();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to create branch.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleCreate}
        className="glass-panel flex flex-wrap items-end gap-3 rounded-2xl p-4"
      >
        <label className="min-w-[200px] flex-1 text-xs font-semibold text-slate-300">
          New branch name
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="feat/new-endpoint"
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs font-normal text-slate-100 outline-none focus:border-violet-500"
          />
        </label>

        <label className="text-xs font-semibold text-slate-300">
          Source
          <select
            value={fromBranch}
            onChange={(e) => setFromBranch(e.target.value)}
            className="mt-1 block rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs font-normal text-slate-100 outline-none focus:border-violet-500"
          >
            {(branches.length > 0
              ? branches
              : [{ name: repository?.defaultBranch || "main" }]
            ).map((b) => (
              <option key={b.name} value={b.name} className="bg-slate-900">
                {b.name}
              </option>
            ))}
          </select>
        </label>

        <button
          type="submit"
          disabled={creating}
          className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-violet-600/25 transition hover:brightness-110 disabled:opacity-60"
        >
          <Plus className="h-3.5 w-3.5" />
          {creating ? "Creating..." : "Create branch"}
        </button>

        {error && (
          <p className="flex w-full items-center gap-1.5 text-xs text-rose-300">
            <AlertCircle className="h-3.5 w-3.5" />
            {error}
          </p>
        )}
      </form>

      {branches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 p-10 text-center">
          <GitBranch className="mx-auto h-7 w-7 text-violet-400" />
          <p className="mt-2 text-sm font-semibold text-slate-100">
            No branches yet
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Create a branch above or push from the CLI.
          </p>
        </div>
      ) : (
        <div className="glass-panel divide-y divide-slate-800/80 overflow-hidden rounded-2xl">
          {branches.map((branch) => {
            const isDefault = branch.name === repository?.defaultBranch;
            return (
              <div
                key={branch.name}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <GitBranch className="h-4 w-4 text-violet-400" />
                  <span className="font-mono font-semibold text-slate-100">
                    {branch.name}
                  </span>
                  {isDefault && (
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      default
                    </span>
                  )}
                </div>
                {branch.commitHash ? (
                  <HashChip hash={branch.commitHash} />
                ) : (
                  <span className="text-slate-500">No commits pushed</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
