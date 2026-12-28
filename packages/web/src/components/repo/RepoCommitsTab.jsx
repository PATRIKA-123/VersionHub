import { useEffect, useState } from "react";
import { Link, useOutletContext, useParams } from "react-router-dom";
import { GitBranch, GitCommit, AlertCircle } from "lucide-react";
import { repoApi } from "../../lib/api";
import { Avatar, HashChip } from "../ui/DesignSystem";

function formatAuthor(author, fallback) {
  if (!author) return fallback;
  if (typeof author === "string") return author;
  return author.displayName || author.username || author.name || fallback;
}

export default function RepoCommitsTab() {
  const { owner = "", repo = "" } = useParams();
  const { repository = null, branches = [], pushTick = 0 } = useOutletContext() || {};

  const defaultBranch = repository?.defaultBranch || branches[0]?.name || "main";
  const [selectedBranch, setSelectedBranch] = useState(defaultBranch);
  const [commitsState, setCommitsState] = useState({
    key: "",
    commits: [],
    error: "",
  });

  const activeBranch = branches.some((b) => b.name === selectedBranch)
    ? selectedBranch
    : defaultBranch;
  const fetchKey = `${owner}/${repo}:${activeBranch}:${pushTick}`;
  const loading = !commitsState.key.startsWith(`${owner}/${repo}:${activeBranch}:`);
  const commits = loading ? [] : commitsState.commits;
  const error = loading ? "" : commitsState.error;

  useEffect(() => {
    if (!owner || !repo || !activeBranch) return;
    let active = true;

    repoApi
      .commits(owner, repo, activeBranch)
      .then((res) => {
        if (!active) return;
        const list = res.data?.commits ?? res.data?.history ?? [];
        setCommitsState({ key: fetchKey, commits: list, error: "" });
      })
      .catch((err) => {
        if (!active) return;
        const status = err.response?.status;
        setCommitsState({
          key: fetchKey,
          commits: [],
          error:
            status === 404
              ? ""
              : err.response?.data?.error || "Failed to load commit history.",
        });
      });

    return () => {
      active = false;
    };
  }, [activeBranch, fetchKey, owner, repo]);

  return (
    <div className="space-y-4">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
        <div className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200">
          <GitBranch className="h-3.5 w-3.5 text-violet-400" />
          <select
            value={activeBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            aria-label="Select branch for commits"
            className="bg-transparent font-mono text-xs text-slate-100 outline-none"
          >
            {(branches.length > 0 ? branches : [{ name: activeBranch }]).map((b) => (
              <option key={b.name} value={b.name} className="bg-slate-900">
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <span className="text-xs text-slate-400">
          {commits.length} commit{commits.length === 1 ? "" : "s"} on{" "}
          <code className="font-mono text-violet-300">{activeBranch}</code>
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-400">
          Loading commits...
        </div>
      ) : commits.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 p-10 text-center">
          <GitCommit className="mx-auto h-7 w-7 text-violet-400" />
          <p className="mt-2 text-sm font-semibold text-slate-100">
            No commits on {activeBranch} yet
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Push commits from the CLI to inspect history here.
          </p>
        </div>
      ) : (
        <div className="glass-panel divide-y divide-slate-800/80 overflow-hidden rounded-2xl">
          {commits.map((commit) => {
            const hash = commit.hash || commit.id || "";
            const authorName = formatAuthor(commit.author, owner);
            const dateValue = commit.timestamp || commit.createdAt || commit.date;
            return (
              <div
                key={hash || commit.message}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs transition hover:bg-slate-800/40"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={authorName} size="sm" />
                  <div className="min-w-0">
                    <Link
                      to={`/${owner}/${repo}/commit/${hash}`}
                      className="block truncate text-sm font-semibold text-slate-100 hover:text-violet-300"
                    >
                      {commit.message || "Untitled commit"}
                    </Link>
                    <p className="mt-0.5 text-slate-400">
                      <span className="font-medium text-slate-300">
                        {authorName}
                      </span>
                      {dateValue
                        ? ` · ${new Date(dateValue).toLocaleString()}`
                        : ""}
                    </p>
                  </div>
                </div>
                {hash && (
                  <Link to={`/${owner}/${repo}/commit/${hash}`}>
                    <HashChip hash={hash} />
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
