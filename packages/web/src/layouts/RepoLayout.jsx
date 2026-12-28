import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useParams } from "react-router-dom";
import { Globe, Lock, Copy, Check } from "lucide-react";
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

export default function RepoLayout({
  repositories = [],
  currentUser = null,
  onRepositoryUpdated,
  onRepositoryDeleted,
}) {
  const { owner = "", repo = "" } = useParams();
  const basePath = `/${owner}/${repo}`;

  const listedRepository = repositories.find(
    (item) =>
      item.slug === repo &&
      (item.owner?.username || "").toLowerCase() === owner.toLowerCase()
  );
  const [loadedState, setLoadedState] = useState({
    path: "",
    repository: null,
    branches: [],
    error: "",
  });
  const [copied, setCopied] = useState(false);

  const repository =
    loadedState.path === basePath && loadedState.repository
      ? loadedState.repository
      : listedRepository || null;
  const branches = loadedState.path === basePath ? loadedState.branches : [];
  const error = loadedState.path === basePath ? loadedState.error : "";

  const loadRepository = useCallback(
    (activeRef = { current: true }) => {
      Promise.all([
        listedRepository
          ? Promise.resolve({ data: { repo: listedRepository } })
          : repoApi.get(owner, repo),
        repoApi.branches(owner, repo),
      ])
        .then(([repoResponse, branchResponse]) => {
          if (!activeRef.current) return;
          setLoadedState({
            path: basePath,
            repository: repoResponse.data?.repo || null,
            branches: branchResponse.data?.branches ?? [],
            error: "",
          });
        })
        .catch((loadError) => {
          if (!activeRef.current) return;
          setLoadedState({
            path: basePath,
            repository: null,
            branches: [],
            error:
              loadError.response?.data?.error || "Failed to load repository",
          });
        });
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

  const handleRepositoryUpdated = (updated) => {
    setLoadedState((prev) => ({
      ...prev,
      path: basePath,
      repository: updated,
    }));
    onRepositoryUpdated?.(updated);
  };

  const outletContext = {
    repository,
    branches,
    currentUser,
    cloneUrl,
    refreshRepo: () => loadRepository({ current: true }),
    onRepositoryUpdated: handleRepositoryUpdated,
    onRepositoryDeleted,
  };

  return (
    <div className="space-y-5">
      {repository && (
        <div className="rounded-2xl border border-white/80 bg-white/75 p-5 shadow-lg shadow-slate-900/[0.04] backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                <Link
                  to={`/${owner}`}
                  className="font-normal text-slate-500 hover:text-violet-600"
                >
                  {owner}
                </Link>
                <span className="font-normal text-slate-400"> / </span>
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

            <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/90 px-3 py-1.5 text-xs shadow-sm">
              <span className="max-w-[200px] truncate font-mono text-slate-600 sm:max-w-[280px]">
                {cloneUrl}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="text-slate-400 transition hover:text-violet-600"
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

      <nav className="flex flex-wrap items-center gap-1 border-b border-slate-200/80 pb-px">
        {REPOSITORY_TABS.map((tab) => {
          const to = tab.relativePath
            ? `${basePath}/${tab.relativePath}`
            : basePath;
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
      ) : (
        <Outlet context={outletContext} />
      )}
    </div>
  );
}
