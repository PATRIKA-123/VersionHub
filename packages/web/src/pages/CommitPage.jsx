import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  ChevronRight,
  ChevronDown,
  MessageSquarePlus,
  Columns2,
  Rows3,
  ChevronsUpDown,
  GitBranch,
  Send,
  GitCommit,
} from "lucide-react";
import AppShell from "../components/AppShell";
import { HashChip, VerifiedBadge, Avatar } from "../components/DesignSystem";
import { commitApi } from "../lib/api";

function DiffText({ line }) {
  if (!line.parts) return <span>{line.text}</span>;
  const highlightClass =
    line.type === "add"
      ? "bg-emerald-200/80 text-emerald-950 rounded px-0.5"
      : "bg-rose-200/80 text-rose-950 rounded px-0.5";

  return (
    <span>
      {line.parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <mark key={idx} className={highlightClass}>
            {part}
          </mark>
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
    </span>
  );
}

export default function CommitPage({
  user,
  repository = null,
  commit = null,
  changedFiles = [],
  onNavigateTab,
  onOpenCommit,
}) {
  const { owner = "", repo = "", hash = "" } = useParams();
  const [viewMode, setViewMode] = useState("unified");
  const [collapsed, setCollapsed] = useState({});
  const [activeFile, setActiveFile] = useState(changedFiles[0]?.path || "");
  const [commentKey, setCommentKey] = useState(null);
  const [commentText, setCommentText] = useState("");
  const [comments, setComments] = useState({});
  const [loadedCommit, setLoadedCommit] = useState(commit);
  const [loadingCommit, setLoadingCommit] = useState(false);
  const [commitError, setCommitError] = useState("");

  useEffect(() => {
    if (!owner || !repo || !hash) return;
    let active = true;
    setLoadingCommit(true);
    setCommitError("");
    commitApi
      .details(owner, repo, hash)
      .then(({ data }) => {
        if (active) setLoadedCommit(data?.commit || null);
      })
      .catch((error) => {
        if (active) setCommitError(error.response?.data?.error || "Failed to load commit");
      })
      .finally(() => {
        if (active) setLoadingCommit(false);
      });
    return () => {
      active = false;
    };
  }, [owner, repo, hash]);

  const effectiveCommit = loadedCommit || commit;

  const commitId = effectiveCommit?.id || effectiveCommit?.hash || hash || "unknown";
  const repoFullName = repository?.fullName || (owner && repo ? `${owner}/${repo}` : "Repository");
  const branch = effectiveCommit?.branch || repository?.defaultBranch || "main";
  const allCollapsed = changedFiles.length > 0 && changedFiles.every((f) => collapsed[f.path]);

  const toggleAll = () => {
    const next = {};
    for (const f of changedFiles) next[f.path] = !allCollapsed;
    setCollapsed(next);
  };

  const toggleFile = (path) => {
    setCollapsed((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  const submitComment = (key) => {
    if (!commentText.trim()) return;
    setComments((prev) => ({
      ...prev,
      [key]: [
        ...(prev[key] || []),
        { author: user?.displayName || user?.username || "Reviewer", text: commentText.trim() },
      ],
    }));
    setCommentText("");
    setCommentKey(null);
  };

  const authorName =
    effectiveCommit?.author?.displayName ||
    effectiveCommit?.author?.username ||
    effectiveCommit?.author?.name ||
    effectiveCommit?.author ||
    "Unknown author";
  const authorInitials = authorName
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  return (
    <AppShell
      user={user}
      repository={repository}
      activeNav="repos"
      breadcrumb={[owner || repository?.owner || "owner", repo || repository?.name || "repo", "History", commitId]}
      activeBranch={branch}
    >
      {/* Breadcrumb */}
      <nav className="mb-4 flex items-center gap-1.5 text-xs text-slate-500">
        <button
          onClick={() => onNavigateTab?.("overview")}
          className="transition hover:text-violet-700"
        >
          {repoFullName}
        </button>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <button
          onClick={() => onNavigateTab?.("history")}
          className="transition hover:text-violet-700"
        >
          History
        </button>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <span className="font-mono font-medium text-violet-700">{commitId}</span>
      </nav>

      {/* Commit Header Card */}
      <div className="mb-5 rounded-2xl border border-white/80 bg-white/75 p-5 shadow-lg shadow-slate-900/[0.04] backdrop-blur-xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              {effectiveCommit?.message || effectiveCommit?.hash || `Commit ${commitId}`}
            </h1>
            {effectiveCommit?.description && (
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {effectiveCommit.description}
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                <Avatar name={authorName} initials={authorInitials} size="sm" />
                {authorName}
              </span>
              {effectiveCommit?.date && (
                <>
                  <span>·</span>
                  <span>
                    {effectiveCommit.date}
                    {effectiveCommit.relative ? ` (${effectiveCommit.relative})` : ""}
                  </span>
                </>
              )}
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 font-mono text-[11px] text-violet-700">
                <GitBranch className="h-3 w-3" />
                {branch}
              </span>
              {effectiveCommit?.parent && (
                <button
                  onClick={() => onOpenCommit?.(effectiveCommit.parent)}
                  className="inline-flex items-center gap-1 text-slate-500 transition hover:text-violet-700"
                >
                  <span>Parent</span>
                  <span className="font-mono font-medium text-violet-600">{effectiveCommit.parent}</span>
                </button>
              )}
              {effectiveCommit?.verified && <VerifiedBadge label="verified" />}
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-2.5">
            <HashChip hash={commitId} />
            <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/90 px-3 py-1.5 text-xs font-medium shadow-sm">
              <span className="text-slate-600">
                {effectiveCommit?.stats?.files ?? changedFiles.length} files changed
              </span>
              <span className="font-mono font-semibold text-emerald-600">
                +{effectiveCommit?.stats?.additions ?? 0}
              </span>
              <span className="font-mono font-semibold text-rose-600">
                −{effectiveCommit?.stats?.deletions ?? 0}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Empty Diff State */}
      {changedFiles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-10 text-center backdrop-blur-xl">
          <GitCommit className="mx-auto h-7 w-7 text-violet-500" />
          <p className="mt-2 text-sm font-semibold text-slate-800">
            No file diffs available for this commit
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Once connected to your commit diff endpoint, changed files and line-by-line hunks will appear here.
          </p>
        </div>
      ) : (
        <>
          {/* Diff Controls Toolbar */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/75 px-4 py-2.5 shadow-sm backdrop-blur-xl">
            <div className="inline-flex rounded-xl border border-slate-200/80 bg-slate-100/80 p-0.5 text-xs">
              <button
                onClick={() => setViewMode("unified")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                  viewMode === "unified"
                    ? "bg-white text-violet-700 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Rows3 className="h-3.5 w-3.5" />
                Unified
              </button>
              <button
                onClick={() => setViewMode("split")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                  viewMode === "split"
                    ? "bg-white text-violet-700 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                Split
              </button>
            </div>

            <button
              onClick={toggleAll}
              className="btn-light inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-violet-400 hover:text-violet-700"
            >
              <ChevronsUpDown className="h-3.5 w-3.5" />
              {allCollapsed ? "Expand all" : "Collapse all"}
            </button>
          </div>

          {/* Two-Column Diff Workspace */}
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            {/* Left: Changed Files List */}
            <aside className="overflow-hidden rounded-2xl border border-white/80 bg-white/75 shadow-sm backdrop-blur-xl lg:sticky lg:top-20 lg:col-span-3">
              <div className="border-b border-slate-200/70 px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Changed files ({changedFiles.length})
              </div>
              <div className="divide-y divide-slate-200/60">
                {changedFiles.map((file) => {
                  const selected = activeFile === file.path;
                  return (
                    <button
                      key={file.path}
                      onClick={() => {
                        setActiveFile(file.path);
                        setCollapsed((p) => ({ ...p, [file.path]: false }));
                      }}
                      className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition ${
                        selected
                          ? "border-l-2 border-violet-600 bg-violet-50/80 font-medium text-slate-900"
                          : "text-slate-600 hover:bg-white/90"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-amber-100 font-mono text-[10px] font-bold text-amber-700">
                          {file.status || "M"}
                        </span>
                        <span className="truncate font-mono">{file.path}</span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px]">
                        <span className="text-emerald-600">+{file.additions ?? 0}</span>{" "}
                        <span className="text-rose-600">−{file.deletions ?? 0}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Right: Diff Cards */}
            <section className="space-y-5 lg:col-span-9">
              {changedFiles.map((file) => {
                const isCollapsed = !!collapsed[file.path];
                return (
                  <div
                    key={file.path}
                    className="overflow-hidden rounded-2xl border border-white/80 bg-white/80 shadow-sm backdrop-blur-xl"
                  >
                    {/* File Card Header */}
                    <button
                      onClick={() => toggleFile(file.path)}
                      className="flex w-full items-center justify-between gap-3 border-b border-slate-200/70 bg-slate-50/80 px-4 py-3 text-left"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {isCollapsed ? (
                          <ChevronRight className="h-4 w-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-400" />
                        )}
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-amber-100 font-mono text-[11px] font-bold text-amber-700">
                          {file.status || "M"}
                        </span>
                        <span className="truncate font-mono text-xs font-semibold text-slate-800">
                          {file.path}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-xs">
                        <span className="text-emerald-600">+{file.additions ?? 0}</span>{" "}
                        <span className="text-rose-600">−{file.deletions ?? 0}</span>
                      </span>
                    </button>

                    {!isCollapsed && (
                      <div className="overflow-x-auto bg-white font-mono text-xs leading-6">
                        {/* Hunk Header */}
                        {file.hunk && (
                          <div className="border-b border-violet-100 bg-violet-50/80 px-4 py-1 text-[11px] text-violet-700">
                            {file.hunk}
                          </div>
                        )}

                        {viewMode === "unified" ? (
                          <div>
                            {(file.lines || []).map((line, idx) => {
                              const key = `${file.path}:${idx}`;
                              const rowBg =
                                line.type === "add"
                                  ? "bg-emerald-50/90 text-emerald-900"
                                  : line.type === "del"
                                  ? "bg-rose-50/90 text-rose-900"
                                  : "text-slate-700";
                              const marker =
                                line.type === "add" ? "+" : line.type === "del" ? "−" : " ";

                              return (
                                <div key={key}>
                                  <div className={`group flex items-stretch ${rowBg}`}>
                                    <span className="w-10 shrink-0 select-none px-2 text-right text-slate-400">
                                      {line.oldNum ?? ""}
                                    </span>
                                    <span className="w-10 shrink-0 select-none border-r border-slate-200/80 px-2 text-right text-slate-400">
                                      {line.newNum ?? ""}
                                    </span>
                                    <div className="relative flex-1 whitespace-pre px-3">
                                      <button
                                        onClick={() => setCommentKey(key)}
                                        title="Add review comment"
                                        className="absolute -left-2.5 top-1 flex h-4 w-4 items-center justify-center rounded bg-violet-600 text-white opacity-0 shadow transition group-hover:opacity-100"
                                      >
                                        <MessageSquarePlus className="h-3 w-3" />
                                      </button>
                                      <span className="inline-block w-4 select-none opacity-60">
                                        {marker}
                                      </span>
                                      <DiffText line={line} />
                                    </div>
                                  </div>

                                  {(comments[key] || []).map((c, cIdx) => (
                                    <div
                                      key={cIdx}
                                      className="border-y border-slate-200 bg-slate-50 px-6 py-2 font-sans text-xs"
                                    >
                                      <span className="font-semibold text-slate-900">
                                        {c.author}
                                      </span>{" "}
                                      <span className="text-slate-600">{c.text}</span>
                                    </div>
                                  ))}

                                  {commentKey === key && (
                                    <div className="flex items-center gap-2 border-y border-violet-200 bg-violet-50/50 p-3 font-sans">
                                      <input
                                        autoFocus
                                        value={commentText}
                                        onChange={(e) => setCommentText(e.target.value)}
                                        placeholder="Leave a review comment on this line..."
                                        className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-violet-500"
                                      />
                                      <button
                                        onClick={() => submitComment(key)}
                                        className="btn-light inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-500"
                                      >
                                        <Send className="h-3 w-3" /> Comment
                                      </button>
                                      <button
                                        onClick={() => setCommentKey(null)}
                                        className="px-2 text-xs text-slate-500 hover:text-slate-800"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 divide-x divide-slate-200/80">
                            <div>
                              {(file.lines || [])
                                .filter((l) => l.type !== "add")
                                .map((line, i) => (
                                  <div
                                    key={i}
                                    className={`flex whitespace-pre px-2 ${
                                      line.type === "del"
                                        ? "bg-rose-50/90 text-rose-900"
                                        : "text-slate-600"
                                    }`}
                                  >
                                    <span className="w-8 shrink-0 pr-2 text-right text-slate-400">
                                      {line.oldNum}
                                    </span>
                                    <span className="truncate">
                                      <DiffText line={line} />
                                    </span>
                                  </div>
                                ))}
                            </div>
                            <div>
                              {(file.lines || [])
                                .filter((l) => l.type !== "del")
                                .map((line, i) => (
                                  <div
                                    key={i}
                                    className={`flex whitespace-pre px-2 ${
                                      line.type === "add"
                                        ? "bg-emerald-50/90 text-emerald-900"
                                        : "text-slate-600"
                                    }`}
                                  >
                                    <span className="w-8 shrink-0 pr-2 text-right text-slate-400">
                                      {line.newNum}
                                    </span>
                                    <span className="truncate">
                                      <DiffText line={line} />
                                    </span>
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          </div>
        </>
      )}
    </AppShell>
  );
}
