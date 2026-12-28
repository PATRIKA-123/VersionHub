import { useEffect, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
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
  AlertCircle,
} from "lucide-react";
import { HashChip, VerifiedBadge, Avatar } from "../components/ui/DesignSystem";
import { commitApi } from "../lib/api";

function DiffText({ line }) {
  if (!line.parts) return <span>{line.text}</span>;
  const highlightClass =
    line.type === "add"
      ? "bg-emerald-500/30 text-emerald-200 rounded px-0.5"
      : "bg-rose-500/30 text-rose-200 rounded px-0.5";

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

export default function CommitPage({ user }) {
  const { owner = "", repo = "", hash = "" } = useParams();
  const navigate = useNavigate();
  const { repository = null } = useOutletContext() || {};

  const [viewMode, setViewMode] = useState("unified");
  const [collapsed, setCollapsed] = useState({});
  const [activeFile, setActiveFile] = useState("");
  const [commentKey, setCommentKey] = useState(null);
  const [commentText, setCommentText] = useState("");
  const [comments, setComments] = useState({});

  const fetchKey = `${owner}/${repo}:${hash}`;
  const [commitState, setCommitState] = useState({
    key: "",
    commit: null,
    changedFiles: [],
    error: "",
  });

  const loadingCommit = Boolean(owner && repo && hash) && commitState.key !== fetchKey;
  const effectiveCommit = loadingCommit ? null : commitState.commit;
  const changedFiles = loadingCommit ? [] : commitState.changedFiles;
  const commitError = loadingCommit ? "" : commitState.error;

  useEffect(() => {
    if (!owner || !repo || !hash) return;
    let active = true;

    commitApi
      .details(owner, repo, hash)
      .then(({ data }) => {
        if (!active) return;
        const groupedComments = {};
        for (const c of data?.comments ?? []) {
          const key = `${c.filePath}:${c.lineNumber ?? 0}`;
          if (!groupedComments[key]) groupedComments[key] = [];
          groupedComments[key].push({
            author: c.author?.displayName || c.author?.username || "Reviewer",
            text: c.text,
          });
        }
        setComments(groupedComments);
        setCommitState({
          key: fetchKey,
          commit: data?.commit || null,
          changedFiles: data?.changedFiles ?? [],
          error: "",
        });
      })
      .catch((error) => {
        if (!active) return;
        setCommitState({
          key: fetchKey,
          commit: null,
          changedFiles: [],
          error: error.response?.data?.error || "Failed to load commit",
        });
      });

    return () => {
      active = false;
    };
  }, [fetchKey, hash, owner, repo]);

  const commitId = effectiveCommit?.id || effectiveCommit?.hash || hash || "unknown";
  const branch = effectiveCommit?.branch || repository?.defaultBranch || "main";
  const allCollapsed =
    changedFiles.length > 0 && changedFiles.every((f) => collapsed[f.path]);

  const toggleAll = () => {
    const next = {};
    for (const f of changedFiles) next[f.path] = !allCollapsed;
    setCollapsed(next);
  };

  const toggleFile = (path) => {
    setCollapsed((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  const submitComment = async (key, filePath, lineNumber) => {
    const text = commentText.trim();
    if (!text) return;
    try {
      const { data } = await commitApi.addComment(owner, repo, hash, {
        filePath,
        lineNumber,
        text,
      });
      const saved = data?.comment;
      setComments((prev) => ({
        ...prev,
        [key]: [
          ...(prev[key] || []),
          {
            author:
              saved?.author?.displayName ||
              saved?.author?.username ||
              user?.displayName ||
              user?.username ||
              "Reviewer",
            text: saved?.text || text,
          },
        ],
      }));
    } catch {
      setComments((prev) => ({
        ...prev,
        [key]: [
          ...(prev[key] || []),
          {
            author: user?.displayName || user?.username || "Reviewer",
            text,
          },
        ],
      }));
    }
    setCommentText("");
    setCommentKey(null);
  };

  const rawAuthor = effectiveCommit?.author;
  const authorName =
    typeof rawAuthor === "string"
      ? rawAuthor
      : rawAuthor?.displayName ||
        rawAuthor?.username ||
        rawAuthor?.name ||
        "Unknown author";

  return (
    <div className="space-y-5">
      <nav className="flex items-center gap-1.5 text-xs text-slate-400">
        <Link to={`/${owner}/${repo}`} className="transition hover:text-violet-300">
          {owner}/{repo}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
        <Link to={`/${owner}/${repo}/commits`} className="transition hover:text-violet-300">
          Commits
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
        <span className="font-mono font-medium text-violet-300">
          {commitId.slice(0, 7)}
        </span>
      </nav>

      {commitError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{commitError}</span>
        </div>
      )}

      {loadingCommit ? (
        <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-400">
          Loading commit details...
        </div>
      ) : (
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <h2 className="text-lg font-bold tracking-tight text-white">
                {effectiveCommit?.message || `Commit ${commitId.slice(0, 7)}`}
              </h2>
              {effectiveCommit?.description && (
                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                  {effectiveCommit.description}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                <span className="inline-flex items-center gap-2 font-medium text-slate-200">
                  <Avatar name={authorName} size="sm" />
                  {authorName}
                </span>
                {(effectiveCommit?.date || effectiveCommit?.createdAt) && (
                  <>
                    <span>·</span>
                    <span>
                      {effectiveCommit.date ||
                        new Date(effectiveCommit.createdAt).toLocaleString()}
                    </span>
                  </>
                )}
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 py-0.5 font-mono text-[11px] text-violet-300">
                  <GitBranch className="h-3 w-3" />
                  {branch}
                </span>
                {effectiveCommit?.parent && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/${owner}/${repo}/commit/${effectiveCommit.parent}`)
                    }
                    className="inline-flex items-center gap-1 text-slate-400 transition hover:text-violet-300"
                  >
                    <span>Parent</span>
                    <span className="font-mono font-medium text-sky-400">
                      {effectiveCommit.parent.slice(0, 7)}
                    </span>
                  </button>
                )}
                {effectiveCommit?.verified && <VerifiedBadge label="verified" />}
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-end gap-2.5">
              <HashChip hash={commitId} />
              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-1.5 text-xs font-medium">
                <span className="text-slate-300">
                  {effectiveCommit?.stats?.files ?? changedFiles.length} files changed
                </span>
                <span className="font-mono font-semibold text-emerald-400">
                  +{effectiveCommit?.stats?.additions ?? 0}
                </span>
                <span className="font-mono font-semibold text-rose-400">
                  −{effectiveCommit?.stats?.deletions ?? 0}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {changedFiles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 p-10 text-center">
          <GitCommit className="mx-auto h-7 w-7 text-violet-400" />
          <p className="mt-2 text-sm font-semibold text-slate-100">
            No file diffs available for this commit
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Changed files and line-by-line hunks appear here when tree diffs exist.
          </p>
        </div>
      ) : (
        <>
          <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
            <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/70 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("unified")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                  viewMode === "unified"
                    ? "bg-violet-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Rows3 className="h-3.5 w-3.5" />
                Unified
              </button>
              <button
                type="button"
                onClick={() => setViewMode("split")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                  viewMode === "split"
                    ? "bg-violet-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                Split
              </button>
            </div>

            <button
              type="button"
              onClick={toggleAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-violet-500/50"
            >
              <ChevronsUpDown className="h-3.5 w-3.5" />
              {allCollapsed ? "Expand all" : "Collapse all"}
            </button>
          </div>

          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            <aside className="glass-panel overflow-hidden rounded-2xl lg:sticky lg:top-20 lg:col-span-3">
              <div className="border-b border-slate-800/80 px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Changed files ({changedFiles.length})
              </div>
              <div className="divide-y divide-slate-800/70">
                {changedFiles.map((file) => {
                  const selected = activeFile === file.path;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => {
                        setActiveFile(file.path);
                        setCollapsed((p) => ({ ...p, [file.path]: false }));
                      }}
                      className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition ${
                        selected
                          ? "border-l-2 border-violet-500 bg-violet-500/10 font-medium text-white"
                          : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-amber-500/15 font-mono text-[10px] font-bold text-amber-300">
                          {file.status || "M"}
                        </span>
                        <span className="truncate font-mono">{file.path}</span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px]">
                        <span className="text-emerald-400">+{file.additions ?? 0}</span>{" "}
                        <span className="text-rose-400">−{file.deletions ?? 0}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>

            <section className="space-y-5 lg:col-span-9">
              {changedFiles.map((file) => {
                const isCollapsed = !!collapsed[file.path];
                return (
                  <div key={file.path} className="glass-panel overflow-hidden rounded-2xl">
                    <button
                      type="button"
                      onClick={() => toggleFile(file.path)}
                      className="flex w-full items-center justify-between gap-3 border-b border-slate-800/80 bg-slate-900/70 px-4 py-3 text-left"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {isCollapsed ? (
                          <ChevronRight className="h-4 w-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-400" />
                        )}
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-amber-500/15 font-mono text-[11px] font-bold text-amber-300">
                          {file.status || "M"}
                        </span>
                        <span className="truncate font-mono text-xs font-semibold text-slate-100">
                          {file.path}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-xs">
                        <span className="text-emerald-400">+{file.additions ?? 0}</span>{" "}
                        <span className="text-rose-400">−{file.deletions ?? 0}</span>
                      </span>
                    </button>

                    {!isCollapsed && (
                      <div className="overflow-x-auto bg-[#060911] font-mono text-xs leading-6">
                        {file.hunk && (
                          <div className="border-b border-slate-800/80 bg-violet-500/10 px-4 py-1 text-[11px] text-violet-300">
                            {file.hunk}
                          </div>
                        )}

                        {viewMode === "unified" ? (
                          <div>
                            {(file.lines || []).map((line, idx) => {
                              const key = `${file.path}:${idx}`;
                              const rowBg =
                                line.type === "add"
                                  ? "bg-emerald-500/10 text-emerald-200"
                                  : line.type === "del"
                                  ? "bg-rose-500/10 text-rose-200"
                                  : "text-slate-300";
                              const marker =
                                line.type === "add"
                                  ? "+"
                                  : line.type === "del"
                                  ? "−"
                                  : " ";

                              return (
                                <div key={key}>
                                  <div className={`group flex items-stretch ${rowBg}`}>
                                    <span className="w-10 shrink-0 select-none px-2 text-right text-slate-500">
                                      {line.oldNum ?? ""}
                                    </span>
                                    <span className="w-10 shrink-0 select-none border-r border-slate-800 px-2 text-right text-slate-500">
                                      {line.newNum ?? ""}
                                    </span>
                                    <div className="relative flex-1 whitespace-pre px-3">
                                      <button
                                        type="button"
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
                                      className="border-y border-slate-800 bg-slate-900/90 px-6 py-2 font-sans text-xs"
                                    >
                                      <span className="font-semibold text-white">
                                        {c.author}
                                      </span>{" "}
                                      <span className="text-slate-300">{c.text}</span>
                                    </div>
                                  ))}

                                  {commentKey === key && (
                                    <div className="flex items-center gap-2 border-y border-violet-500/30 bg-violet-950/30 p-3 font-sans">
                                      <input
                                        autoFocus
                                        value={commentText}
                                        onChange={(e) => setCommentText(e.target.value)}
                                        placeholder="Leave a review comment on this line (local session)..."
                                        className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-violet-500"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => submitComment(key, file.path, idx)}
                                        className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
                                      >
                                        <Send className="h-3 w-3" /> Comment
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setCommentKey(null)}
                                        className="px-2 text-xs text-slate-400 hover:text-slate-200"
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
                          <div className="grid grid-cols-2 divide-x divide-slate-800">
                            <div>
                              {(file.lines || [])
                                .filter((l) => l.type !== "add")
                                .map((line, i) => (
                                  <div
                                    key={i}
                                    className={`flex whitespace-pre px-2 ${
                                      line.type === "del"
                                        ? "bg-rose-500/10 text-rose-200"
                                        : "text-slate-300"
                                    }`}
                                  >
                                    <span className="w-8 shrink-0 pr-2 text-right text-slate-500">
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
                                        ? "bg-emerald-500/10 text-emerald-200"
                                        : "text-slate-300"
                                    }`}
                                  >
                                    <span className="w-8 shrink-0 pr-2 text-right text-slate-500">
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
    </div>
  );
}
