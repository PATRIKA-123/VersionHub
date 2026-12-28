import { useState } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router-dom";
import { Globe, Lock, Save, Check, Trash2 } from "lucide-react";
import { repoApi } from "../../lib/api";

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
    const confirmed = window.confirm(
      `Delete ${owner}/${repo}? This permanently removes branches, commits, and review history.`
    );
    if (!confirmed) return;

    setDeleting(true);
    setSaveError("");
    try {
      await repoApi.remove(owner, repo);
      onRepositoryDeleted?.(repository?.id, owner, repo);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setSaveError(
        err.response?.data?.error || "Failed to delete repository."
      );
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleSaveSettings}
        className="space-y-5 rounded-2xl border border-white/80 bg-white/75 p-6 shadow-sm backdrop-blur-xl"
      >
        <div>
          <h2 className="text-base font-bold text-slate-900">
            General settings
          </h2>
          <p className="text-xs text-slate-500">
            Update repository details, default branch, and visibility.
          </p>
        </div>

        {saveError && (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700"
          >
            {saveError}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-700">
            Repository name
            <input
              value={repoName}
              onChange={(e) => setRepoName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-normal text-slate-900 outline-none focus:border-violet-500"
            />
          </label>

          <label className="text-xs font-semibold text-slate-700">
            Default branch
            <select
              value={defaultBranch}
              onChange={(e) => setDefaultBranch(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-normal text-slate-900 outline-none focus:border-violet-500"
            >
              {(branches.length > 0 ? branches : [{ name: defaultBranch }]).map(
                (b) => (
                  <option key={b.name} value={b.name}>
                    {b.name}
                  </option>
                )
              )}
            </select>
          </label>

          <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
            Description
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description for this repository..."
              className="mt-1.5 w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-normal text-slate-900 outline-none focus:border-violet-500"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
          <div>
            <p className="text-xs font-semibold text-slate-800">
              Repository visibility
            </p>
            <p className="text-[11px] text-slate-500">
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
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-slate-300 bg-white text-slate-700"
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
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <Check className="h-3.5 w-3.5" /> Repository settings saved.
            </span>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={saving}
            className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-500/25 transition hover:bg-violet-500 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />{" "}
            {saving ? "Saving..." : "Save changes"}
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-rose-200 bg-white/75 p-6 shadow-sm backdrop-blur-xl">
        <h3 className="text-sm font-bold text-rose-700">Danger zone</h3>
        <p className="mt-1 text-xs text-slate-500">
          Deleting this repository permanently removes its branches, commits,
          and review history.
        </p>
        <button
          type="button"
          disabled={deleting}
          onClick={handleDeleteRepo}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
        >
          <Trash2 className="h-3.5 w-3.5" />{" "}
          {deleting ? "Deleting..." : "Delete repository"}
        </button>
      </div>
    </div>
  );
}
