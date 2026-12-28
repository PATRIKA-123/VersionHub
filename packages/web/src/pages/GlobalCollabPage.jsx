import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { GitPullRequest, CircleDot, MessageSquare, GitBranch } from "lucide-react";
import { workspaceApi } from "../lib/api";
import { StatusBadge } from "../components/ui/DesignSystem";

export default function GlobalCollabPage({ mode = "pulls" }) {
  const [filter, setFilter] = useState("ALL");
  const [state, setState] = useState({ mode: "", items: [], loading: true });

  useEffect(() => {
    let active = true;
    const loader =
      mode === "pulls"
        ? workspaceApi.pulls().then((r) => r.data?.pulls ?? [])
        : mode === "issues"
        ? workspaceApi.issues().then((r) => r.data?.issues ?? [])
        : workspaceApi.discussions().then((r) => r.data?.discussions ?? []);

    loader
      .then((items) => {
        if (active) setState({ mode, items, loading: false });
      })
      .catch(() => {
        if (active) setState({ mode, items: [], loading: false });
      });

    return () => {
      active = false;
    };
  }, [mode]);

  const loading = state.loading || state.mode !== mode;
  const items = loading ? [] : state.items;

  if (mode === "pulls") {
    const visible = items.filter(
      (p) => filter === "ALL" || (p.status || "").toUpperCase() === filter
    );
    return (
      <div className="space-y-6">
        <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-bold text-white">
              <GitPullRequest className="h-5 w-5 text-violet-400" />
              Pull Requests
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              All merge reviews across your owned and collaborated repositories.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/70 p-0.5 text-xs">
            {["ALL", "OPEN", "MERGED", "CLOSED"].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setFilter(s)}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${
                  filter === s
                    ? "bg-violet-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {s[0] + s.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-400">
            Loading pull requests...
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 p-10 text-center">
            <GitPullRequest className="mx-auto h-7 w-7 text-violet-400" />
            <p className="mt-2 text-sm font-semibold text-slate-100">
              No pull requests found
            </p>
          </div>
        ) : (
          <div className="glass-panel divide-y divide-slate-800/80 overflow-hidden rounded-2xl">
            {visible.map((pr) => {
              const owner = pr.repo?.owner?.username;
              const slug = pr.repo?.slug;
              const prNum = pr.number ?? pr.id;
              return (
                <Link
                  key={pr.id}
                  to={`/${owner}/${slug}/reviews/${prNum}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-slate-800/40"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-slate-400">
                        {owner}/{slug}
                      </span>
                      <span className="text-sm font-semibold text-slate-100">
                        {pr.title}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        #{prNum}
                      </span>
                      <StatusBadge status={pr.status} />
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span>@{pr.author?.username}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 font-mono text-sky-400">
                        <GitBranch className="h-3 w-3" />
                        {pr.sourceBranch} → {pr.targetBranch}
                      </span>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                    <MessageSquare className="h-3.5 w-3.5" />
                    {pr._count?.comments ?? 0}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (mode === "issues") {
    const visible = items.filter(
      (i) => filter === "ALL" || (i.status || "").toUpperCase() === filter
    );
    return (
      <div className="space-y-6">
        <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-bold text-white">
              <CircleDot className="h-5 w-5 text-emerald-400" />
              Issues
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              All issues across your accessible repositories.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/70 p-0.5 text-xs">
            {["ALL", "OPEN", "CLOSED"].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setFilter(s)}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${
                  filter === s
                    ? "bg-violet-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {s[0] + s.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-400">
            Loading issues...
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 p-10 text-center">
            <CircleDot className="mx-auto h-7 w-7 text-emerald-400" />
            <p className="mt-2 text-sm font-semibold text-slate-100">
              No issues found
            </p>
          </div>
        ) : (
          <div className="glass-panel divide-y divide-slate-800/80 overflow-hidden rounded-2xl">
            {visible.map((issue) => {
              const owner = issue.repo?.owner?.username;
              const slug = issue.repo?.slug;
              return (
                <Link
                  key={issue.id}
                  to={`/${owner}/${slug}/issues`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-slate-800/40"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-slate-400">
                        {owner}/{slug}
                      </span>
                      <span className="text-sm font-semibold text-slate-100">
                        {issue.title}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        #{issue.id}
                      </span>
                      <StatusBadge status={issue.status} />
                    </div>
                    <p className="text-xs text-slate-400">
                      @{issue.author?.username} ·{" "}
                      {issue.createdAt
                        ? new Date(issue.createdAt).toLocaleDateString()
                        : ""}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                    <MessageSquare className="h-3.5 w-3.5" />
                    {issue._count?.comments ?? 0}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-white">
            <MessageSquare className="h-5 w-5 text-sky-400" />
            Discussions
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Architecture RFCs, Q&amp;A, and community threads across your repositories.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-400">
          Loading discussions...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 p-10 text-center">
          <MessageSquare className="mx-auto h-7 w-7 text-sky-400" />
          <p className="mt-2 text-sm font-semibold text-slate-100">
            No discussions yet
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((thread) => {
            const owner = thread.repo?.owner?.username;
            const slug = thread.repo?.slug;
            return (
              <Link
                key={thread.id}
                to={`/${owner}/${slug}/discussions`}
                className="glass-panel block rounded-2xl p-5 transition hover:border-violet-500/50"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-slate-400">
                    {owner}/{slug}
                  </span>
                  <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                    {thread.category}
                  </span>
                  <span className="font-mono text-xs text-slate-500">
                    #{thread.id}
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-bold text-white">{thread.title}</h3>
                <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                  {thread.body}
                </p>
                <p className="mt-2 text-[11px] text-slate-500">
                  @{thread.author?.username} · {thread._count?.upvotes ?? 0} upvotes ·{" "}
                  {thread._count?.replies ?? 0} replies
                </p>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
