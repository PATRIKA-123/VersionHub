import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Globe,
  Lock,
  GitBranch,
  Copy,
  Check,
  ShieldCheck,
  Users,
  Trash2,
  FolderGit2,
  GitCommit,
  GitPullRequestDraft,
  Save,
} from "lucide-react";
import { repoApi } from "../lib/api";

const REPOSITORY_TABS = [
  { id: "files", label: "Files", relativePath: "" },
  { id: "commits", label: "Commits", relativePath: "commits" },
  { id: "reviews", label: "Reviews", relativePath: "reviews" },
  { id: "branches", label: "Branches", relativePath: "branches" },
  { id: "integrity", label: "Integrity", relativePath: "integrity" },
  { id: "members", label: "Members", relativePath: "members" },
  { id: "settings", label: "Settings", relativePath: "settings" },
];

export default function RepoLayout({ repositories = [], currentUser = null }) {
  const { owner = "", repo = "" } = useParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const basePath = `/${owner}/${repo}`;

  const currentTab = (() => {
    const rest = pathname.slice(basePath.length).replace(/^\/+|\/+$/g, "");
    if (!rest) return "files";
    const firstSegment = rest.split("/")[0];
    if (firstSegment === "commit") return "commits";
    return REPOSITORY_TABS.some((t) => t.id === firstSegment) ? firstSegment : "files";
  })();

  const listedRepository = repositories.find(
    (item) => item.slug === repo && item.owner?.username === owner
  );
  const [loadedRepository, setLoadedRepository] = useState(null);
  const [branches, setBranches] = useState([]);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const repository =
    listedRepository ||
    (loadedRepository?.path === basePath ? loadedRepository.value : null);

  // Settings form state
  const [repoName, setRepoName] = useState("");
  const [description, setDescription] = useState("");
  const [defaultBranch, setDefaultBranch] = useState("main");
  const [isPublic, setIsPublic] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (repository) {
      setRepoName(repository.name || repository.slug || "");
      setDescription(repository.description || "");
      setDefaultBranch(repository.defaultBranch || "main");
      setIsPublic(Boolean(repository.isPublic));
    }
  }, [repository]);

  const loadRepository = useCallback(
    async (activeRef = { current: true }) => {
      setError("");
      try {
        const [repoResponse, branchResponse] = await Promise.all([
          listedRepository ? Promise.resolve({ data: { repo: listedRepository } }) : repoApi.get(owner, repo),
          repoApi.branches(owner, repo),
        ]);
        if (!activeRef.current) return;
        if (repoResponse.data?.repo) {
          setLoadedRepository({ path: basePath, value: repoResponse.data.repo });
        }
        setBranches(branchResponse.data?.branches ?? []);
      } catch (loadError) {
        if (!activeRef.current) return;
        setError(loadError.response?.data?.error || "Failed to load repository");
      }
    },
    [basePath, listedRepository, owner, repo]
  );

  useEffect(() => {
    const activeRef = { current: true };
    loadRepository(activeRef);
    return () => {
      activeRef.current = false;
    };
  }, [loadRepository]);

  const cloneUrl = `${window.location.origin}/${owner}/${repo}.git`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(cloneUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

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
      setLoadedRepository({ path: basePath, value: updated });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
      if (updated.slug && updated.slug !== repo) {
        navigate(`/${owner}/${updated.slug}/settings`, { replace: true });
      }
    } catch (err) {
      setSaveError(err.response?.data?.error || "Failed to save repository settings.");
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
      navigate("/", { replace: true });
    } catch (err) {
      setSaveError(err.response?.data?.error || "Failed to delete repository.");
      setDeleting(false);
    }
  };

  const outletContext = {
    repository,
    branches,
    currentUser,
    cloneUrl,
    refreshRepo: () => loadRepository({ current: true }),
  };

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#F6F7FB] text-slate-800">
      {/* Moving Ambient Light Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-orb-slow absolute -top-24 -left-24 h-96 w-96 rounded-full bg-violet-400/20 blur-3xl" />
        <div className="animate-orb-slower absolute top-40 -right-24 h-[420px] w-[420px] rounded-full bg-sky-300/25 blur-3xl" />
        <div className="animate-orb-slow absolute bottom-10 left-1/3 h-80 w-80 rounded-full bg-emerald-300/20 blur-3xl" />
      </div>

      <div className="relative z-10 mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
        {/* Repo Header Card */}
        {repository && (
          <div className="rounded-2xl border border-white/80 bg-white/75 p-5 shadow-lg shadow-slate-900/[0.04] backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">
                  <span className="font-normal text-slate-500">{owner} / </span>
                  {repository.name || repository.slug}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    repository.isPublic
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-slate-100 text-slate-600"
                  }`}
                >
                  {repository.isPublic ? (
                    <Globe className="h-3 w-3" />
                  ) : (
                    <Lock className="h-3 w-3" />
                  )}
                  {repository.isPublic ? "Public" : "Private"}
                </span>
              </div>

              {/* Clone URL pill */}
              <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/90 px-3 py-1.5 text-xs shadow-sm">
                <span className="max-w-[200px] truncate font-mono text-slate-600 sm:max-w-[280px]">
                  {cloneUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="text-slate-400 hover:text-violet-600 transition"
                  title="Copy clone URL"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tabs Bar — No Horizontal Scrollbar */}
        <nav className="flex flex-wrap items-center gap-1 border-b border-slate-200/80 pb-px">
          {REPOSITORY_TABS.map((tab) => {
            const to = tab.relativePath ? `${basePath}/${tab.relativePath}` : basePath;
            return (
              <NavLink
                key={tab.id}
                to={to}
                end={!tab.relativePath}
                className={({ isActive }) =>
                  `relative inline-flex items-center gap-2 whitespace-nowrap px-3.5 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? "font-semibold text-violet-700"
                      : "text-slate-500 hover:text-slate-900"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span>{tab.label}</span>
                    {isActive && (
                      <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-violet-600" />
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Body */}
        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
          >
            {error}
          </p>
        ) : !repository ? (
          <p className="rounded-2xl border border-white/80 bg-white/70 p-6 text-sm text-slate-500 backdrop-blur-xl">
            Loading repository...
          </p>
        ) : currentTab === "settings" ? (
          <div className="space-y-5">
            <form
              onSubmit={handleSaveSettings}
              className="rounded-2xl border border-white/80 bg-white/75 p-6 shadow-sm backdrop-blur-xl space-y-5"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900">General settings</h2>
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
                    {(branches.length > 0 ? branches : [{ name: defaultBranch }]).map((b) => (
                      <option key={b.name} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="sm:col-span-2 text-xs font-semibold text-slate-700">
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
                  <p className="text-xs font-semibold text-slate-800">Repository visibility</p>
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
                  {isPublic ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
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
                  className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-500/25 hover:bg-violet-500 transition disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" /> {saving ? "Saving..." : "Save changes"}
                </button>
              </div>
            </form>

            <div className="rounded-2xl border border-rose-200 bg-white/75 p-6 shadow-sm backdrop-blur-xl">
              <h3 className="text-sm font-bold text-rose-700">Danger zone</h3>
              <p className="mt-1 text-xs text-slate-500">
                Deleting this repository permanently removes its branches, commits, and review history.
              </p>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteRepo}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" /> {deleting ? "Deleting..." : "Delete repository"}
              </button>
            </div>
          </div>
        ) : currentTab === "branches" || currentTab === "integrity" || currentTab === "members" ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-10 text-center backdrop-blur-xl">
            {currentTab === "branches" ? (
              <GitBranch className="mx-auto h-7 w-7 text-violet-500" />
            ) : currentTab === "integrity" ? (
              <ShieldCheck className="mx-auto h-7 w-7 text-violet-500" />
            ) : currentTab === "members" ? (
              <Users className="mx-auto h-7 w-7 text-violet-500" />
            ) : (
              <FolderGit2 className="mx-auto h-7 w-7 text-violet-500" />
            )}
            <p className="mt-2 text-sm font-semibold capitalize text-slate-800">{currentTab}</p>
            <p className="mt-1 text-xs text-slate-500">
              {currentTab === "branches" && branches.length > 0
                ? `${branches.length} branch(es): ${branches.map((b) => b.name).join(", ")}`
                : `No dedicated route wired yet for ${currentTab} in ${owner}/${repo}.`}
            </p>
          </div>
        ) : (
          <Outlet context={outletContext} />
        )}
      </div>
    </div>
  );
}
