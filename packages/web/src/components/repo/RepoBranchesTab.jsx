import { useCallback, useEffect, useState } from "react";
import { useOutletContext, useParams } from "react-router-dom";
import { GitBranch, Plus, AlertCircle, ShieldCheck, Trash2 } from "lucide-react";
import { repoApi } from "../../lib/api";
import { HashChip } from "../ui/DesignSystem";

export default function RepoBranchesTab() {
  const { owner = "", repo = "" } = useParams();
  const {
    repository = null,
    branches = [],
    isOwner = false,
    refreshRepo,
  } = useOutletContext() || {};

  const [name, setName] = useState("");
  const [fromBranch, setFromBranch] = useState(
    repository?.defaultBranch || "main"
  );
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  // Branch protection rules
  const [rules, setRules] = useState([]);
  const [ruleForm, setRuleForm] = useState({
    pattern: repository?.defaultBranch || "main",
    requirePr: true,
    requiredApprovals: 1,
    requireStatusChecks: false,
    requiredCheckContexts: "versionhub/ci",
    allowForcePush: false,
    allowDeletion: false,
  });
  const [savingRule, setSavingRule] = useState(false);
  const [ruleError, setRuleError] = useState("");

  const loadRules = useCallback(() => {
    repoApi
      .protections(owner, repo)
      .then((res) => setRules(res.data?.rules ?? []))
      .catch(() => {});
  }, [owner, repo]);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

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

  const handleSaveRule = async (e) => {
    e.preventDefault();
    if (!ruleForm.pattern.trim()) return;
    setSavingRule(true);
    setRuleError("");
    try {
      await repoApi.saveProtection(owner, repo, {
        ...ruleForm,
        pattern: ruleForm.pattern.trim(),
        requiredApprovals: Number(ruleForm.requiredApprovals) || 0,
        requiredCheckContexts: ruleForm.requiredCheckContexts
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      loadRules();
    } catch (err) {
      setRuleError(
        err.response?.data?.error || "Failed to save branch protection rule."
      );
    } finally {
      setSavingRule(false);
    }
  };

  const handleDeleteRule = async (ruleId) => {
    setRuleError("");
    try {
      await repoApi.deleteProtection(owner, repo, ruleId);
      loadRules();
    } catch (err) {
      setRuleError(err.response?.data?.error || "Failed to delete rule.");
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

      {/* Branch Protection Rules */}
      <div className="glass-panel space-y-4 rounded-2xl p-5">
        <div className="flex items-center gap-2.5 border-b border-slate-800/80 pb-3">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
          <div>
            <h3 className="text-sm font-bold text-white">
              Branch protection rules
            </h3>
            <p className="text-xs text-slate-400">
              Enforced on Git pushes (<code className="font-mono">pre-receive</code>), live web commits, and PR merges.
            </p>
          </div>
        </div>

        {ruleError && (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {ruleError}
          </p>
        )}

        {rules.length === 0 ? (
          <p className="text-xs text-slate-500">
            No branch protection rules configured yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-800/80">
            {rules.map((rule) => (
              <li
                key={rule.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="space-y-1">
                  <p className="font-mono font-semibold text-violet-300">
                    {rule.pattern}
                  </p>
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    {rule.requirePr && (
                      <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-sky-300">
                        Require PR
                      </span>
                    )}
                    {rule.requiredApprovals > 0 && (
                      <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
                        {rule.requiredApprovals} approval(s)
                      </span>
                    )}
                    {rule.requireStatusChecks && (
                      <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-violet-300">
                        Checks: {(rule.requiredCheckContexts || []).join(", ") || "any"}
                      </span>
                    )}
                    {!rule.allowForcePush && (
                      <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                        Block force-push
                      </span>
                    )}
                    {!rule.allowDeletion && (
                      <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-rose-300">
                        Block delete
                      </span>
                    )}
                  </div>
                </div>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => handleDeleteRule(rule.id)}
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                    title="Delete protection rule"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {isOwner && (
          <form
            onSubmit={handleSaveRule}
            className="space-y-3 border-t border-slate-800/80 pt-4 text-xs"
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="font-semibold text-slate-300">
                Branch pattern
                <input
                  value={ruleForm.pattern}
                  onChange={(e) =>
                    setRuleForm({ ...ruleForm, pattern: e.target.value })
                  }
                  placeholder="main or release/*"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-violet-500"
                />
              </label>
              <label className="font-semibold text-slate-300">
                Required approvals
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={ruleForm.requiredApprovals}
                  onChange={(e) =>
                    setRuleForm({ ...ruleForm, requiredApprovals: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 outline-none focus:border-violet-500"
                />
              </label>
              <label className="font-semibold text-slate-300">
                Required status checks
                <input
                  value={ruleForm.requiredCheckContexts}
                  onChange={(e) =>
                    setRuleForm({
                      ...ruleForm,
                      requiredCheckContexts: e.target.value,
                    })
                  }
                  placeholder="versionhub/ci"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-violet-500"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-4 text-slate-300">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={ruleForm.requirePr}
                  onChange={(e) =>
                    setRuleForm({ ...ruleForm, requirePr: e.target.checked })
                  }
                  className="rounded border-slate-600 bg-slate-900 text-violet-600"
                />
                Require PR before push
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={ruleForm.requireStatusChecks}
                  onChange={(e) =>
                    setRuleForm({
                      ...ruleForm,
                      requireStatusChecks: e.target.checked,
                    })
                  }
                  className="rounded border-slate-600 bg-slate-900 text-violet-600"
                />
                Require status checks
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={ruleForm.allowForcePush}
                  onChange={(e) =>
                    setRuleForm({
                      ...ruleForm,
                      allowForcePush: e.target.checked,
                    })
                  }
                  className="rounded border-slate-600 bg-slate-900 text-violet-600"
                />
                Allow force push
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={ruleForm.allowDeletion}
                  onChange={(e) =>
                    setRuleForm({
                      ...ruleForm,
                      allowDeletion: e.target.checked,
                    })
                  }
                  className="rounded border-slate-600 bg-slate-900 text-violet-600"
                />
                Allow deletion
              </label>
            </div>

            <button
              type="submit"
              disabled={savingRule}
              className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {savingRule ? "Saving rule..." : "Save protection rule"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
