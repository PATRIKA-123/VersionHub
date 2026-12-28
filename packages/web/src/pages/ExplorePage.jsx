import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FolderGit2, Globe, Search, GitBranch, Compass, GitCommit } from "lucide-react";
import { workspaceApi } from "../lib/api";

export default function ExplorePage({ repositories = [], mode = "explore" }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [publicRepos, setPublicRepos] = useState([]);
  const [loadingExplore, setLoadingExplore] = useState(mode === "explore");

  useEffect(() => {
    if (mode !== "explore") return;
    let active = true;
    workspaceApi
      .explore()
      .then((res) => {
        if (active) setPublicRepos(res.data?.repos ?? []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingExplore(false);
      });
    return () => {
      active = false;
    };
  }, [mode]);

  const items = useMemo(() => {
    const base = mode === "repositories" ? repositories : publicRepos;
    const q = search.trim().toLowerCase();
    return base.filter((repo) => {
      const matchesVis =
        filter === "all"
          ? true
          : filter === "public"
          ? Boolean(repo.isPublic)
          : !repo.isPublic;
      const matchesQ =
        !q ||
        (repo.name || "").toLowerCase().includes(q) ||
        (repo.slug || "").toLowerCase().includes(q) ||
        (repo.description || "").toLowerCase().includes(q);
      return matchesVis && matchesQ;
    });
  }, [filter, mode, publicRepos, repositories, search]);

  return (
    <div className="space-y-6">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-white">
            {mode === "repositories" ? (
              <FolderGit2 className="h-5 w-5 text-violet-400" />
            ) : (
              <Compass className="h-5 w-5 text-sky-400" />
            )}
            {mode === "repositories" ? "All Repositories" : "Explore VersionHub"}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            {mode === "repositories"
              ? "Browse and filter your owned and collaborated repositories."
              : "Discover public repositories hosted on VersionHub."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search repositories..."
              className="rounded-xl border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-violet-500"
            />
          </div>
          {mode === "repositories" && (
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-violet-500"
            >
              <option value="all">All</option>
              <option value="public">Public</option>
              <option value="private">Private</option>
            </select>
          )}
        </div>
      </div>

      {mode === "explore" && loadingExplore ? (
        <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-400">
          Loading public repositories...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 p-10 text-center">
          <FolderGit2 className="mx-auto h-7 w-7 text-violet-400" />
          <p className="mt-2 text-sm font-semibold text-slate-100">
            No repositories found
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {mode === "explore"
              ? "Public repositories created by users will appear here."
              : "Create a repository or adjust your filters."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((repo) => {
            const owner = repo.owner?.username || "user";
            return (
              <Link
                key={repo.id}
                to={`/${owner}/${repo.slug}`}
                className="glass-panel group flex flex-col justify-between rounded-2xl p-5 transition hover:border-violet-500/50"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-mono text-sm font-semibold text-slate-100 group-hover:text-violet-300">
                      <FolderGit2 className="h-4 w-4 text-violet-400" />
                      {owner}/{repo.slug}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      <Globe className="h-2.5 w-2.5" />
                      {repo.isPublic ? "Public" : "Private"}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs text-slate-400">
                    {repo.description || "No description provided."}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1 font-mono">
                    <GitBranch className="h-3 w-3 text-violet-400" />
                    {repo.defaultBranch || "main"}
                  </span>
                  {repo._count?.commits !== undefined && (
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <GitCommit className="h-3 w-3 text-sky-400" />
                      {repo._count.commits} commits
                    </span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
