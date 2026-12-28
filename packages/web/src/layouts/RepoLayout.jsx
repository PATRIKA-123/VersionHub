import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Globe,
  Lock,
  Copy,
  Check,
  GitFork,
  Radio,
  Star,
  Eye,
} from "lucide-react";
import { repoApi } from "../lib/api";
import { getServerOrigin, getSocket } from "../lib/socket";

const REPOSITORY_TABS = [
  { id: "files", label: "Files", relativePath: "" },
  { id: "commits", label: "Commits", relativePath: "commits" },
  { id: "reviews", label: "Pull Requests", relativePath: "reviews" },
  { id: "issues", label: "Issues", relativePath: "issues" },
  { id: "discussions", label: "Discussions", relativePath: "discussions" },
  { id: "branches", label: "Branches", relativePath: "branches" },
  { id: "actions", label: "Actions", relativePath: "actions" },
  { id: "webhooks", label: "Webhooks", relativePath: "webhooks" },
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

  const listedRepository = repositories.find((item) => {
    const ns = item.org?.slug || item.owner?.username || "";
    return item.slug === repo && ns.toLowerCase() === owner.toLowerCase();
  });
  const [loadedState, setLoadedState] = useState({
    path: "",
    repository: null,
    role: null,
    branches: [],
    error: "",
  });
  const [copied, setCopied] = useState(false);
  const [forking, setForking] = useState(false);
  const [starring, setStarring] = useState(false);
  const [forkError, setForkError] = useState("");
  const [pushTick, setPushTick] = useState(0);
  const [liveBanner, setLiveBanner] = useState("");

  const repository =
    loadedState.path === basePath && loadedState.repository
      ? loadedState.repository
      : listedRepository || null;
  const repoRole = loadedState.path === basePath ? loadedState.role : null;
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
            role: repoResponse.data?.role || null,
            branches: branchResponse.data?.branches ?? [],
            error: "",
          });
        })
        .catch((loadError) => {
          if (!activeRef.current) return;
          setLoadedState({
            path: basePath,
            repository: null,
            role: null,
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
    const onStar = (payload) => {
      if (typeof payload?.starsCount !== "number") return;
      setLoadedState((prev) =>
        prev.repository
          ? {
              ...prev,
              repository: {
                ...prev.repository,
                _count: {
                  ...prev.repository._count,
                  stars: payload.starsCount,
                },
              },
            }
          : prev
      );
    };
    const onReview = () => setPushTick((t) => t + 1);

    socket.on("repo:push", onPush);
    socket.on("branch:created", onBranch);
    socket.on("fork:created", onFork);
    socket.on("star:updated", onStar);
    socket.on("review:created", onReview);
    socket.on("review:updated", onReview);

    return () => {
      socket.emit("repo:leave", { owner, repo });
      socket.off("repo:push", onPush);
      socket.off("branch:created", onBranch);
      socket.off("fork:created", onFork);
      socket.off("star:updated", onStar);
      socket.off("review:created", onReview);
      socket.off("review:updated", onReview);
    };
  }, [loadRepository, owner, repo]);

  const ns = repository?.org?.slug || owner;
  const cloneUrl = `${getServerOrigin()}/${ns}/${repo}.git`;
  const isOwner = Boolean(
    currentUser?.id &&
      (repository?.ownerId === currentUser.id || repoRole === "OWNER")
  );
  const canWrite = isOwner || repoRole === "WRITE";

  const handleCopy = () => {
    navigator.clipboard?.writeText(cloneUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleToggleStar = async () => {
    if (!currentUser) {
      navigate("/login");
      return;
    }
    setStarring(true);
    try {
      const { data } = await repoApi.toggleStar(owner, repo);
      setLoadedState((prev) =>
        prev.repository
          ? {
              ...prev,
              repository: {
                ...prev.repository,
                starredByMe: Boolean(data.starred),
                _count: {
                  ...prev.repository._count,
                  stars: data.starsCount,
                },
              },
            }
          : prev
      );
    } catch (err) {
      setForkError(err.response?.data?.error || "Failed to toggle star.");
    } finally {
      setStarring(false);
    }
  };

  const handleWatchMode = async (mode) => {
    if (!currentUser) {
      navigate("/login");
      return;
    }
    try {
      const { data } = await repoApi.setWatch(owner, repo, mode);
      setLoadedState((prev) =>
        prev.repository
          ? {
              ...prev,
              repository: {
                ...prev.repository,
                watchMode: data.mode,
                _count: {
                  ...prev.repository._count,
                  watchers: data.watchersCount,
                },
              },
            }
          : prev
      );
    } catch (err) {
      setForkError(err.response?.data?.error || "Failed to update watch mode.");
    }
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
    repoRole,
    isOwner,
    canWrite,
    branches,
    currentUser,
    cloneUrl,
    pushTick,
    refreshRepo: () => loadRepository({ current: true }),
    onRepositoryUpdated: handleRepositoryUpdated,
    onRepositoryDeleted,
  };

  const parentNs =
    repository?.forkedFrom?.org?.slug ||
    repository?.forkedFrom?.owner?.username;

  return (
    <div className="space-y-5">
      {repository && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-panel space-y-3 rounded-2xl p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-bold tracking-tight text-white">
                  <Link
                    to={repository.org ? `/orgs/${repository.org.slug}` : `/${owner}`}
                    className="font-normal text-slate-400 hover:text-violet-300"
                  >
                    {ns}
                  </Link>
                  <span className="font-normal text-slate-600"> / </span>
                  {repository.name || repository.slug}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    repository.isPublic
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-slate-700 bg-slate-800/80 text-slate-300"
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
                  className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300"
                >
                  <Radio className="h-3 w-3 animate-pulse" />
                  Live
                </span>
              </div>

              {repository.forkedFrom && (
                <p className="text-[11px] text-slate-400">
                  Forked from{" "}
                  <Link
                    to={`/${parentNs}/${repository.forkedFrom.slug}`}
                    className="font-mono font-medium text-violet-300 hover:underline"
                  >
                    {parentNs}/{repository.forkedFrom.slug}
                  </Link>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Star toggle */}
              <motion.button
                whileTap={{ scale: 0.94 }}
                type="button"
                disabled={starring}
                onClick={handleToggleStar}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  repository.starredByMe
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                    : "border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/40 hover:text-amber-300"
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    repository.starredByMe ? "fill-amber-400 text-amber-400" : ""
                  }`}
                />
                <span>{repository.starredByMe ? "Starred" : "Star"}</span>
                <span className="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                  {repository._count?.stars ?? 0}
                </span>
              </motion.button>

              {/* Watch selector */}
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300">
                <Eye className="h-3.5 w-3.5 text-sky-400" />
                <select
                  aria-label="Watch repository mode"
                  value={repository.watchMode || "ignore"}
                  onChange={(e) => handleWatchMode(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-slate-200 outline-none"
                >
                  <option value="ignore" className="bg-slate-900">Watch: Ignore</option>
                  <option value="participating" className="bg-slate-900">Watch: Participating</option>
                  <option value="all" className="bg-slate-900">Watch: All</option>
                </select>
              </div>

              {currentUser && !isOwner && (
                <button
                  type="button"
                  disabled={forking}
                  onClick={handleFork}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-violet-500/50 hover:text-white disabled:opacity-60"
                >
                  <GitFork className="h-3.5 w-3.5" />
                  <span>{forking ? "Forking..." : "Fork"}</span>
                  <span className="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    {repository._count?.forks ?? 0}
                  </span>
                </button>
              )}
              {isOwner && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-400">
                  <GitFork className="h-3.5 w-3.5 text-slate-500" />
                  <span>Forks</span>
                  <span className="font-mono font-semibold text-slate-200">
                    {repository._count?.forks ?? 0}
                  </span>
                </span>
              )}

              <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs">
                <span className="max-w-[190px] truncate font-mono text-slate-300 sm:max-w-[260px]">
                  {cloneUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="text-slate-400 transition hover:text-violet-300"
                  title="Copy Git Smart HTTP URL"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {forkError && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {forkError}
            </p>
          )}
          {liveBanner && (
            <p className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300">
              <Radio className="h-3.5 w-3.5" />
              {liveBanner}
            </p>
          )}
        </motion.div>
      )}

      <nav className="flex items-center gap-1 overflow-x-auto border-b border-slate-800/80 pb-px">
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
                `relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap px-3.5 py-2.5 text-xs font-medium transition sm:text-sm ${
                  isActive
                    ? "font-semibold text-violet-300"
                    : "text-slate-400 hover:text-slate-100"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span>{tab.label}</span>
                  {isActive && (
                    <motion.span
                      layoutId="repo-tab-underline"
                      transition={{ type: "spring", stiffness: 380, damping: 30 }}
                      className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-gradient-to-r from-violet-500 to-sky-400"
                    />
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
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300"
        >
          {error}
        </p>
      ) : !repository ? (
        <p className="glass-panel rounded-2xl p-6 text-sm text-slate-400">
          Loading repository...
        </p>
      ) : (
        <Outlet context={outletContext} />
      )}
    </div>
  );
}
