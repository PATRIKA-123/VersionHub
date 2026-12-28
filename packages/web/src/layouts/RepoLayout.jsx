import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate, useParams } from "react-router-dom";
import { Globe, Lock, Copy, Check, GitFork, Radio } from "lucide-react";
import { repoApi } from "../lib/api";
import { getServerOrigin, getSocket } from "../lib/socket";

const REPOSITORY_TABS = [
  { id: "files", label: "Files", relativePath: "" },
  { id: "commits", label: "Commits", relativePath: "commits" },
  { id: "reviews", label: "Pull Requests", relativePath: "reviews" },
  { id: "issues", label: "Issues", relativePath: "issues" },
  { id: "discussions", label: "Discussions", relativePath: "discussions" },
  { id: "branches", label: "Branches", relativePath: "branches" },
  { id: "integrity", label: "Integrity", relativePath: "integrity" },
  { id: "members", label: "Members", relativePath: "members" },
  { id: "settings", label: "Settings", relativePath: "settings" },
];

export default function RepoLayout({
  repositories = [],
  currentUser = null,
  onRepositoryCreated,
  onRepositoryUpdated,
  onRepositoryDeleted,
}) {
  const { owner = "", repo = "" } = useParams();
  const navigate = useNavigate();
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
  const [forking, setForking] = useState(false);
  const [forkError, setForkError] = useState("");
  const [pushTick, setPushTick] = useState(0);
  const [liveBanner, setLiveBanner] = useState("");

  const repository =
    loadedState.path === basePath && loadedState.repository
      ? loadedState.repository
      : listedRepository || null;
  const branches = loadedState.path === basePath ? loadedState.branches : [];
  const error = loadedState.path === basePath ? loadedState.error : "";

  const loadRepository = useCallback(
    (activeRef = { current: true }) => {
      Promise.all([repoApi.get(owner, repo), repoApi.branches(owner, repo)])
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
    [basePath, owner, repo]
  );

  useEffect(() => {
    const activeRef = { current: true };
    loadRepository(activeRef);
    return () => {
      activeRef.current = false;
    };
  }, [loadRepository]);

  // Real-time repository updates via Socket.IO
  useEffect(() => {
    if (!owner || !repo) return;
    const socket = getSocket();
    socket.emit("repo:join", { owner, repo });

    const bump = (msg) => {
      setPushTick((t) => t + 1);
      loadRepository({ current: true });
      if (msg) {
        setLiveBanner(msg);
        setTimeout(() => setLiveBanner(""), 3500);
      }
    };

    const onPush = (payload) =>
      bump(`Live update: ${payload?.actor || "someone"} pushed to ${payload?.branch || "repo"}`);
    const onBranch = (payload) =>
      bump(`Live update: branch '${payload?.branch?.name || ""}' created`);
    const onFork = (payload) =>
      bump(`Live update: forked by @${payload?.owner || "user"}`);
    const onReview = () => setPushTick((t) => t + 1);

    socket.on("repo:push", onPush);
    socket.on("branch:created", onBranch);
    socket.on("fork:created", onFork);
    socket.on("review:created", onReview);
    socket.on("review:updated", onReview);

    return () => {
      socket.emit("repo:leave", { owner, repo });
      socket.off("repo:push", onPush);
      socket.off("branch:created", onBranch);
      socket.off("fork:created", onFork);
      socket.off("review:created", onReview);
      socket.off("review:updated", onReview);
    };
  }, [loadRepository, owner, repo]);

  const cloneUrl = `${getServerOrigin()}/${owner}/${repo}.git`;
  const isOwner = Boolean(
    currentUser?.id && repository?.ownerId === currentUser.id
  );

  const handleCopy = () => {
    navigator.clipboard?.writeText(cloneUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleFork = async () => {
    setForking(true);
    setForkError("");
    try {
      const { data } = await repoApi.fork(owner, repo);
      if (data?.repo) {
        onRepositoryCreated?.(data.repo);
        navigate(`/${data.repo.owner?.username || currentUser?.username}/${data.repo.slug}`);
      }
    } catch (err) {
      setForkError(err.response?.data?.error || "Failed to fork repository.");
    } finally {
      setForking(false);
    }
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
    pushTick,
    refreshRepo: () => loadRepository({ current: true }),
    onRepositoryUpdated: handleRepositoryUpdated,
    onRepositoryDeleted,
  };

  return (
    <div className="space-y-5">
      {repository && (
        <div className="rounded-2xl border border-white/80 bg-white/75 p-5 shadow-lg shadow-slate-900/[0.04] backdrop-blur-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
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
                <span
                  title="Real-time updates connected"
                  className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700"
                >
                  <Radio className="h-3 w-3 animate-pulse" />
                  Live
                </span>
              </div>

              {repository.forkedFrom && (
                <p className="text-[11px] text-slate-500">
                  Forked from{" "}
                  <Link
                    to={`/${repository.forkedFrom.owner?.username}/${repository.forkedFrom.slug}`}
                    className="font-mono font-medium text-violet-600 hover:underline"
                  >
                    {repository.forkedFrom.owner?.username}/{repository.forkedFrom.slug}
                  </Link>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {currentUser && !isOwner && (
                <button
                  type="button"
                  disabled={forking}
                  onClick={handleFork}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-violet-400 hover:text-violet-700 disabled:opacity-60"
                >
                  <GitFork className="h-3.5 w-3.5" />
                  <span>{forking ? "Forking..." : "Fork"}</span>
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                    {repository._count?.forks ?? 0}
                  </span>
                </button>
              )}
              {isOwner && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">
                  <GitFork className="h-3.5 w-3.5 text-slate-400" />
                  <span>Forks</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {repository._count?.forks ?? 0}
                  </span>
                </span>
              )}

              <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/90 px-3 py-1.5 text-xs shadow-sm">
                <span className="max-w-[210px] truncate font-mono text-slate-600 sm:max-w-[300px]">
                  {cloneUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="text-slate-400 transition hover:text-violet-600"
                  title="Copy Git Smart HTTP URL"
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

          {forkError && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {forkError}
            </p>
          )}
          {liveBanner && (
            <p className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800">
              <Radio className="h-3.5 w-3.5" />
              {liveBanner}
            </p>
          )}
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
