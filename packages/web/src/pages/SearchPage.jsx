import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Search,
  FolderGit2,
  FileCode2,
  CircleDot,
  GitPullRequest,
  GitCommit,
  UserRound,
} from "lucide-react";
import { searchApi } from "../lib/api";
import { Avatar, EmptyState, StatusBadge } from "../components/ui/DesignSystem";

const TABS = [
  { id: "all", label: "All" },
  { id: "code", label: "Code" },
  { id: "repos", label: "Repositories" },
  { id: "prs", label: "Pull Requests" },
  { id: "issues", label: "Issues" },
  { id: "commits", label: "Commits" },
  { id: "users", label: "Developers" },
];

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const initialQ = params.get("q") || "";
  const initialType = params.get("type") || "all";

  const [input, setInput] = useState(initialQ);
  const searchKey = `${initialQ}::${initialType}`;
  const [searchState, setSearchState] = useState({
    key: "",
    results: {
      repos: [],
      code: [],
      issues: [],
      prs: [],
      commits: [],
      users: [],
    },
  });

  useEffect(() => {
    if (!initialQ.trim()) return;
    let active = true;
    searchApi
      .query(initialQ, initialType)
      .then(({ data }) => {
        if (active) {
          setSearchState({
            key: searchKey,
            results: {
              repos: data?.repos ?? [],
              code: data?.code ?? [],
              issues: data?.issues ?? [],
              prs: data?.prs ?? [],
              commits: data?.commits ?? [],
              users: data?.users ?? [],
            },
          });
        }
      })
      .catch(() => {
        if (active) {
          setSearchState({
            key: searchKey,
            results: { repos: [], code: [], issues: [], prs: [], commits: [], users: [] },
          });
        }
      });
    return () => {
      active = false;
    };
  }, [initialQ, initialType, searchKey]);

  const loading = Boolean(initialQ.trim()) && searchState.key !== searchKey;
  const results = initialQ.trim()
    ? searchState.results
    : { repos: [], code: [], issues: [], prs: [], commits: [], users: [] };

  const submitSearch = (e) => {
    e.preventDefault();
    setParams({ q: input.trim(), type: initialType });
  };

  const setType = (next) => {
    setParams({ q: initialQ, type: next });
  };

  const total =
    results.repos.length +
    results.code.length +
    results.issues.length +
    results.prs.length +
    results.commits.length +
    results.users.length;

  return (
    <div className="space-y-6">
      <form onSubmit={submitSearch} className="glass-panel flex flex-wrap gap-3 rounded-2xl p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-400" />
          <input
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search code lines, repositories, PRs, issues, commits, or developers..."
            className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 outline-none focus:border-violet-500"
          />
        </div>
        <button
          type="submit"
          className="btn-light rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-5 py-2.5 text-xs font-semibold text-white"
        >
          Search
        </button>
      </form>

      <div className="flex flex-wrap gap-1 border-b border-slate-800 pb-px">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setType(t.id)}
            className={`relative px-3.5 py-2 text-xs font-medium transition ${
              initialType === t.id ? "text-white" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {t.label}
            {initialType === t.id && (
              <motion.span
                layoutId="search-tab-underline"
                className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-violet-500 to-sky-400"
              />
            )}
          </button>
        ))}
      </div>

      {!initialQ.trim() ? (
        <EmptyState
          icon={Search}
          title="Full-text code & platform search"
          description="Searches real Git repository blobs via git grep plus Postgres repositories, pull requests, issues, commits, and users."
        />
      ) : loading ? (
        <div className="glass-panel rounded-2xl p-8 text-center text-xs text-slate-400">
          Searching across accessible repositories...
        </div>
      ) : total === 0 ? (
        <EmptyState
          icon={Search}
          title={`No results for "${initialQ}"`}
          description="Try a shorter keyword or switch search tabs."
        />
      ) : (
        <div className="space-y-5">
          {results.code.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                <FileCode2 className="h-3.5 w-3.5 text-sky-400" /> Code matches ({results.code.length})
              </h2>
              <div className="glass-panel divide-y divide-slate-800/80 overflow-hidden rounded-2xl">
                {results.code.map((hit, idx) => (
                  <Link
                    key={`${hit.repoId}-${hit.path}-${hit.line}-${idx}`}
                    to={`/${hit.owner}/${hit.slug}/edit/${encodeURIComponent(hit.branch)}/${hit.path}`}
                    className="block space-y-1.5 px-5 py-3.5 transition hover:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-violet-300">
                        {hit.owner}/{hit.slug} <span className="text-slate-500">/</span>{" "}
                        <span className="text-slate-200">{hit.path}</span>
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">line {hit.line}</span>
                    </div>
                    <pre className="truncate rounded-lg bg-[#060911] px-3 py-1.5 font-mono text-[11px] text-sky-200">
                      {hit.snippet}
                    </pre>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {results.repos.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                <FolderGit2 className="h-3.5 w-3.5 text-violet-400" /> Repositories ({results.repos.length})
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                {results.repos.map((r) => {
                  const ns = r.org?.slug || r.owner.username;
                  return (
                    <Link key={r.id} to={`/${ns}/${r.slug}`} className="glass-panel rounded-2xl p-4 hover:border-violet-500/50">
                      <p className="font-mono text-sm font-semibold text-white">{ns}/{r.slug}</p>
                      <p className="mt-1 text-xs text-slate-400">{r.description || "No description."}</p>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {results.prs.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                <GitPullRequest className="h-3.5 w-3.5 text-emerald-400" /> Pull Requests ({results.prs.length})
              </h2>
              <div className="glass-panel divide-y divide-slate-800/80 overflow-hidden rounded-2xl">
                {results.prs.map((p) => {
                  const ns = p.repo.org?.slug || p.repo.owner.username;
                  const num = p.number ?? p.id;
                  return (
                    <Link key={p.id} to={`/${ns}/${p.repo.slug}/reviews/${num}`} className="flex items-center justify-between gap-3 px-5 py-3 text-xs hover:bg-slate-800/40">
                      <span className="font-medium text-slate-100">{ns}/{p.repo.slug} · {p.title} <span className="font-mono text-slate-500">#{num}</span></span>
                      <StatusBadge status={p.status} />
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {results.issues.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                <CircleDot className="h-3.5 w-3.5 text-amber-400" /> Issues ({results.issues.length})
              </h2>
              <div className="glass-panel divide-y divide-slate-800/80 overflow-hidden rounded-2xl">
                {results.issues.map((i) => {
                  const ns = i.repo.org?.slug || i.repo.owner.username;
                  return (
                    <Link key={i.id} to={`/${ns}/${i.repo.slug}/issues`} className="flex items-center justify-between gap-3 px-5 py-3 text-xs hover:bg-slate-800/40">
                      <span className="font-medium text-slate-100">{ns}/{i.repo.slug} · {i.title} <span className="font-mono text-slate-500">#{i.id}</span></span>
                      <StatusBadge status={i.status} />
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {results.commits.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                <GitCommit className="h-3.5 w-3.5 text-sky-400" /> Commits ({results.commits.length})
              </h2>
              <div className="glass-panel divide-y divide-slate-800/80 overflow-hidden rounded-2xl">
                {results.commits.map((c) => {
                  const ns = c.repo.org?.slug || c.repo.owner.username;
                  return (
                    <Link key={c.id} to={`/${ns}/${c.repo.slug}/commit/${c.hash}`} className="flex items-center justify-between gap-3 px-5 py-3 text-xs hover:bg-slate-800/40">
                      <span className="truncate font-medium text-slate-100">{ns}/{c.repo.slug} · {c.message}</span>
                      <span className="font-mono text-violet-300">{c.hash.slice(0, 7)}</span>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {results.users.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                <UserRound className="h-3.5 w-3.5 text-fuchsia-400" /> Developers ({results.users.length})
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                {results.users.map((u) => (
                  <Link key={u.id} to={`/${u.username}`} className="glass-panel flex items-center gap-3 rounded-2xl p-3.5 hover:border-violet-500/50">
                    <Avatar name={u.displayName || u.username} avatarUrl={u.avatarUrl || ""} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-white">{u.displayName || u.username}</p>
                      <p className="truncate font-mono text-[11px] text-slate-400">@{u.username}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
