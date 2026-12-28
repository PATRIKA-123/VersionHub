import { useState } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router-dom";
import { Globe, Lock, Save, Check, Trash2 } from "lucide-react";
import { repoApi } from "../../lib/api";
import { ConfirmDialog } from "../ui/DesignSystem";

export default function RepoSettingsTab() {
  const { owner = "", repo = "" } = useParams();
  const navigate = useNavigate();
  const {
    repository = null,
    branches = [],
    onRepositoryUpdated,
    onRepositoryDeleted,
  } = useOutletContext() || {};

  const [repoName, setRepoName] = useState(
    repository?.name || repository?.slug || ""
  );
  const [description, setDescription] = useState(repository?.description || "");
  const [defaultBranch, setDefaultBranch] = useState(
    repository?.defaultBranch || "main"
  );
  const [isPublic, setIsPublic] = useState(Boolean(repository?.isPublic));
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveError("");
    setSavedNotice(false);
    try {
      const { data } = await repoApi.update(owner, repo, {
        name: repoName.trim(),
        description,
        defaultBranch,
        isPublic,
      });
      const updated = data?.repo || {
        ...repository,
        name: repoName.trim(),
        description,
        defaultBranch,
        isPublic,
      };
      onRepositoryUpdated?.(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
      if (updated.slug && updated.slug !== repo) {
        navigate(`/${owner}/${updated.slug}/settings`, { replace: true });
      }
    } catch (err) {
      setSaveError(
        err.response?.data?.error || "Failed to save repository settings."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRepo = async () => {
    setDeleting(true);
    setSaveError("");
    try {
      await repoApi.remove(owner, repo);
      onRepositoryDeleted?.(repository?.id, owner, repo);
      setConfirmOpen(false);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setSaveError(
        err.response?.data?.error || "Failed to delete repository."
      );
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleSaveSettings}
        className="glass-panel space-y-5 rounded-2xl p-6"
      >
        <div>
          <h2 className="text-base font-bold text-white">General settings</h2>
          <p className="text-xs text-slate-400">
            Update repository details, default branch, and visibility.
          </p>
        </div>

        {saveError && (
          <p
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300"
          >
            {saveError}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-300">
            Repository name
            <input
              value={repoName}
              onChange={(e) => setRepoName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-normal text-slate-100 outline-none focus:border-violet-500"
            />
          </label>

          <label className="text-xs font-semibold text-slate-300">
            Default branch
            <select
              value={defaultBranch}
              onChange={(e) => setDefaultBranch(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-normal text-slate-100 outline-none focus:border-violet-500"
            >
              {(branches.length > 0 ? branches : [{ name: defaultBranch }]).map(
                (b) => (
                  <option key={b.name} value={b.name} className="bg-slate-900">
                    {b.name}
                  </option>
                )
              )}
            </select>
          </label>

          <label className="text-xs font-semibold text-slate-300 sm:col-span-2">
            Description
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description for this repository..."
              className="mt-1.5 w-full resize-none rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-normal text-slate-100 outline-none focus:border-violet-500"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div>
            <p className="text-xs font-semibold text-slate-200">
              Repository visibility
            </p>
            <p className="text-[11px] text-slate-400">
              {isPublic
                ? "Anyone can view and clone this repository."
                : "Only you and invited members can access this repository."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsPublic((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
              isPublic
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-slate-700 bg-slate-800 text-slate-200"
            }`}
          >
            {isPublic ? (
              <Globe className="h-3.5 w-3.5" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            {isPublic ? "Public" : "Private"}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <Check className="h-3.5 w-3.5" /> Repository settings saved.
            </span>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={saving}
            className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-600/25 transition hover:brightness-110 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />{" "}
            {saving ? "Saving..." : "Save changes"}
          </button>
        </div>
      </form>

      <div className="glass-panel rounded-2xl border-rose-500/30 p-6">
        <h3 className="text-sm font-bold text-rose-400">Danger zone</h3>
        <p className="mt-1 text-xs text-slate-400">
          Deleting this repository permanently removes its branches, commits,
          and review history.
        </p>
        <button
          type="button"
          disabled={deleting}
          onClick={() => setConfirmOpen(true)}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-60"
        >
          <Trash2 className="h-3.5 w-3.5" />{" "}
          {deleting ? "Deleting..." : "Delete repository"}
        </button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        danger
        loading={deleting}
        title={`Delete ${owner}/${repo}?`}
        description="This permanently removes branches, commits, objects, and review history from VersionHub."
        confirmLabel="Delete repository"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleDeleteRepo}
      />
    </div>
  );
}
