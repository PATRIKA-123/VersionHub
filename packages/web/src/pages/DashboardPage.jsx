import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Plus,
  Lock,
  Globe,
  FolderGit2,
  X,
  Search,
  KeyRound,
  UserRound,
  GitBranch,
  ShieldCheck,
  GitPullRequest,
  ArrowUpRight,
  Flame,
} from "lucide-react";
import { repoApi, workspaceApi } from "../lib/api";

export default function DashboardPage({
  user = null,
  repositories = [],
  loading = false,
  error: loadError = "",
  onRepositoryCreated,
  openCreateModal = false,
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const wantsNewFromQuery = searchParams.get("new") === "1";

  const [modalOpen, setModalOpen] = useState(false);
  const [activity, setActivity] = useState([]);
  const [search, setSearch] = useState("");
  const [visibility, setVisibility] = useState("all");
  const [form, setForm] = useState({
    name: "",
    description: "",
    isPublic: false,
  });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    workspaceApi
      .activity()
      .then((res) => {
        if (active) setActivity(res.data?.activity ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const showModal = modalOpen || openCreateModal || wantsNewFromQuery;

  const closeModal = () => {
    setModalOpen(false);
    setError("");
    if (wantsNewFromQuery) {
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError("");
    setCreating(true);
    try {
      const response = await repoApi.create(form);
      const created = response.data?.repo;
      if (created) {
        onRepositoryCreated?.(created);
      }
      setForm({ name: "", description: "", isPublic: false });
      closeModal();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to create repository");
    } finally {
      setCreating(false);
    }
  };

  const displayName = user?.displayName || user?.username || "Developer";
  const username = user?.username || "";

  const filteredRepos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return repositories.filter((repo) => {
      const matchesVis =
        visibility === "all"
          ? true
          : visibility === "public"
          ? Boolean(repo.isPublic)
          : !repo.isPublic;
      const matchesQ =
        !q ||
        (repo.name || "").toLowerCase().includes(q) ||
        (repo.slug || "").toLowerCase().includes(q) ||
        (repo.description || "").toLowerCase().includes(q);
      return matchesVis && matchesQ;
    });
  }, [repositories, search, visibility]);

  const publicCount = repositories.filter((r) => r.isPublic).length;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="glass-panel relative overflow-hidden rounded-3xl p-6 sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="pointer-events-none absolute right-24 bottom-0 h-40 w-40 rounded-full bg-sky-500/15 blur-3xl" />

        <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-0.5 text-[11px] font-medium text-violet-300">
              <Flame className="h-3 w-3 text-sky-400" />
              Developer Workspace
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Welcome back, {displayName}
            </h1>
            <p className="max-w-xl text-xs leading-relaxed text-slate-400">
              Manage your SHA-256 verified repositories, inspect merge requests, and sync changes with the <code className="font-mono text-violet-300">vh</code> CLI.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setModalOpen(true)}
                className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Repository
              </motion.button>
              <Link
                to="/tokens"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-violet-500/50 hover:text-white"
              >
                <KeyRound className="h-3.5 w-3.5 text-sky-400" />
                CLI Tokens
              </Link>
              <Link
                to={username ? `/${username}` : "/profile"}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-violet-500/50 hover:text-white"
              >
                <UserRound className="h-3.5 w-3.5 text-violet-400" />
                3D Profile
              </Link>
            </div>
          </div>

          {/* Mini SVG Orbit Graphic */}
          <div className="hidden shrink-0 items-center gap-4 rounded-2xl border border-slate-800/80 bg-slate-950/60 px-5 py-4 sm:flex">
            <svg viewBox="0 0 88 88" className="h-16 w-16">
              <circle cx="44" cy="44" r="34" fill="none" stroke="rgba(139,92,246,0.25)" strokeWidth="1.5" strokeDasharray="4 4" />
              <circle cx="44" cy="44" r="22" fill="none" stroke="rgba(56,189,248,0.35)" strokeWidth="1.5" />
              <circle cx="44" cy="44" r="8" fill="#7c3aed" />
              <circle cx="44" cy="10" r="4" fill="#38bdf8" />
              <circle cx="72" cy="58" r="4" fill="#10b981" />
            </svg>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Total Repos</p>
                <p className="font-mono text-lg font-bold text-white">{repositories.length}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Public</p>
                <p className="font-mono text-lg font-bold text-emerald-400">{publicCount}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Private</p>
                <p className="font-mono text-lg font-bold text-violet-300">
                  {Math.max(0, repositories.length - publicCount)}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Engine</p>
                <p className="font-mono text-xs font-semibold text-sky-400">SHA-256</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Repositories */}
        <section className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">Your Repositories</h2>
              <p className="text-xs text-slate-400">
                Owned and collaborated repositories
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter repositories..."
                  className="rounded-xl border border-slate-800 bg-slate-900/90 py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-violet-500"
                />
              </div>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value)}
                className="rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-300 outline-none focus:border-violet-500"
              >
                <option value="all">All</option>
                <option value="public">Public</option>
                <option value="private">Private</option>
              </select>
            </div>
          </div>

          {loadError && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
            >
              {loadError}
            </p>
          )}

          {loading ? (
            <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-400">
              Loading repositories...
            </div>
          ) : filteredRepos.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 p-10 text-center">
              <FolderGit2 size={32} className="mx-auto mb-2 text-violet-400" />
              <p className="text-sm font-semibold text-slate-100">
                {repositories.length === 0 ? "No repositories yet" : "No matching repositories"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {repositories.length === 0
                  ? "Create your first repository to start pushing code with the CLI."
                  : "Try adjusting your search or visibility filter."}
              </p>
              {repositories.length === 0 && (
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className="btn-light mt-4 inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
                >
                  <Plus size={14} /> New repository
                </button>
              )}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredRepos.map((repo, i) => {
                const ownerName = repo.owner?.username || username;
                return (
                  <motion.div
                    key={repo.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.03 }}
                  >
                    <Link
                      to={`/${ownerName}/${repo.slug}`}
                      className="glass-panel group flex h-full flex-col justify-between rounded-2xl p-5 transition hover:border-violet-500/50"
                    >
                      <div>
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2 text-violet-400">
                            <FolderGit2 size={17} className="shrink-0" />
                            <span className="truncate font-mono text-sm font-semibold text-slate-100 group-hover:text-violet-300">
                              {ownerName}/{repo.slug}
                            </span>
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              repo.isPublic
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                : "border-slate-700 bg-slate-800/80 text-slate-300"
                            }`}
                          >
                            {repo.isPublic ? <Globe size={10} /> : <Lock size={10} />}
                            {repo.isPublic ? "Public" : "Private"}
                          </span>
                        </div>

                        <p className="line-clamp-2 min-h-[2rem] text-xs text-slate-400">
                          {repo.description || "No description provided."}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1 font-mono text-slate-400">
                          <GitBranch className="h-3 w-3 text-violet-400" />
                          {repo.defaultBranch || "main"}
                        </span>
                        <span>
                          {repo.createdAt
                            ? new Date(repo.createdAt).toLocaleDateString()
                            : ""}
                        </span>
                      </div>
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Activity & Quick Links */}
        <aside className="space-y-5 lg:col-span-4">
          <div className="glass-panel space-y-4 rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Recent Activity
              </h3>
            </div>

            {activity.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                No recent commits, reviews, or issues yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {activity.slice(0, 6).map((item) => {
                  const Icon =
                    item.type === "issue"
                      ? ShieldCheck
                      : item.type === "review"
                      ? GitPullRequest
                      : GitBranch;
                  return (
                    <Link
                      key={item.id}
                      to={item.link || "/dashboard"}
                      className="flex items-start gap-3 rounded-xl border border-slate-800/80 bg-slate-900/50 p-3 text-xs transition hover:border-violet-500/40"
                    >
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300">
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-slate-200">
                          {item.action}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-sky-400">
                          {item.target} · {item.branch}
                        </p>
                      </div>
                      <span className="shrink-0 text-[10px] text-slate-500">
                        {item.createdAt
                          ? new Date(item.createdAt).toLocaleDateString()
                          : ""}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          <div className="glass-panel space-y-3 rounded-2xl p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Quick Navigation
            </h3>
            <div className="space-y-2 text-xs">
              {[
                { label: "Browse Pull Requests", to: "/pull-requests" },
                { label: "Open Issues Tracker", to: "/issues" },
                { label: "Join Discussions", to: "/discussions" },
                { label: "Explore Public Repos", to: "/explore" },
              ].map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-900/60 px-3.5 py-2.5 text-slate-300 transition hover:border-violet-500/50 hover:text-white"
                >
                  <span>{link.label}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-slate-500" />
                </Link>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Create Repository Modal */}
      {showModal && (
        <div
          onClick={closeModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-700/80 bg-[#0d1322] p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Create Repository</h2>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Repository Name
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="my-awesome-app"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-violet-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Description
                </label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  placeholder="Optional short description"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-violet-500"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={form.isPublic}
                  onChange={(e) =>
                    setForm({ ...form, isPublic: e.target.checked })
                  }
                  className="rounded border-slate-600 bg-slate-900 text-violet-600 focus:ring-violet-500"
                />
                Make repository public
              </label>

              {error && (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </p>
              )}

              <motion.button
                type="submit"
                disabled={creating}
                whileTap={{ scale: 0.97 }}
                className="btn-light w-full rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 py-2.5 text-sm font-semibold text-white shadow-md shadow-violet-600/25 transition hover:brightness-110 disabled:opacity-60"
              >
                {creating ? "Creating..." : "Create repository"}
              </motion.button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
