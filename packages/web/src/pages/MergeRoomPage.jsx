import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import {
  ChevronRight,
  GitBranch,
  GitMerge,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  MessageSquare,
  GitCommitHorizontal,
  FileDiff,
  Send,
  AlertCircle,
} from "lucide-react";
import { HashChip, VerifiedBadge, Avatar, TerminalSnippet } from "../components/ui/DesignSystem";
import { reviewApi } from "../lib/api";

function getAuthorLabel(author, fallback = "Author") {
  if (!author) return fallback;
  if (typeof author === "string") return author;
  return author.displayName || author.username || author.name || fallback;
}

export default function MergeRoomPage({
  checks = [],
  reviewers = [],
}) {
  const { owner = "", repo = "", id = "" } = useParams();
  const navigate = useNavigate();
  const { repository = null, refreshRepo } = useOutletContext() || {};

  const [activeTab, setActiveTab] = useState("conversation");
  const [reply, setReply] = useState("");
  const [actionError, setActionError] = useState("");
  const [merging, setMerging] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);

  const fetchKey = `${owner}/${repo}:${id}`;
  const [reviewState, setReviewState] = useState({
    key: "",
    review: null,
    commits: [],
    diffs: [],
    error: "",
  });

  const loading = Boolean(owner && repo && id) && reviewState.key !== fetchKey;
  const effectiveReview = loading ? null : reviewState.review;
  const commits = loading ? [] : reviewState.commits;
  const diffs = loading ? [] : reviewState.diffs;
  const loadError = loading ? "" : reviewState.error;

  const loadReview = useCallback(
    (activeRef = { current: true }) => {
      if (!owner || !repo || !id) return;
      reviewApi
        .get(owner, repo, id)
        .then(({ data }) => {
          if (!activeRef.current) return;
          setReviewState({
            key: fetchKey,
            review: data?.review || null,
            commits: data?.commits ?? [],
            diffs: data?.diffs ?? [],
            error: "",
          });
        })
        .catch((error) => {
          if (!activeRef.current) return;
          setReviewState({
            key: fetchKey,
            review: null,
            commits: [],
            diffs: [],
            error: error.response?.data?.error || "Failed to load review",
          });
        });
    },
    [fetchKey, id, owner, repo]
  );

  useEffect(() => {
    const activeRef = { current: true };
    loadReview(activeRef);
    return () => {
      activeRef.current = false;
    };
  }, [loadReview]);

  const status = (effectiveReview?.status || "OPEN").toUpperCase();
  const isMerged = status === "MERGED";
  const isClosed = status === "CLOSED";
  const isDiverged = Boolean(effectiveReview?.diverged) && !isMerged && !isClosed;
  const thread = effectiveReview?.comments ?? [];

  const crId = effectiveReview?.id ?? id ?? "0";
  const crTitle = effectiveReview?.title || `Change Request #${crId}`;
  const authorName = getAuthorLabel(effectiveReview?.author);
  const sourceBranch = effectiveReview?.sourceBranch || "feature";
  const targetBranch =
    effectiveReview?.targetBranch || repository?.defaultBranch || "main";

  const handleReply = async (e) => {
    e.preventDefault();
    const text = reply.trim();
    if (!text) return;
    setSubmittingComment(true);
    setActionError("");
    try {
      const { data } = await reviewApi.addComment(owner, repo, id, {
        body: text,
      });
      if (data?.comment) {
        setReviewState((prev) => ({
          ...prev,
          review: prev.review
            ? {
                ...prev.review,
                comments: [...(prev.review.comments ?? []), data.comment],
              }
            : prev.review,
        }));
      } else {
        loadReview({ current: true });
      }
      setReply("");
    } catch (err) {
      setActionError(err.response?.data?.error || "Failed to post comment.");
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleMerge = async () => {
    setMerging(true);
    setActionError("");
    try {
      const { data } = await reviewApi.merge(owner, repo, id);
      setReviewState((prev) => ({
        ...prev,
        review: data?.review
          ? { ...prev.review, ...data.review }
          : prev.review
          ? { ...prev.review, status: "MERGED" }
          : prev.review,
      }));
      refreshRepo?.();
    } catch (err) {
      setActionError(err.response?.data?.error || "Failed to merge review.");
    } finally {
      setMerging(false);
    }
  };

  const handleToggleStatus = async (nextStatus) => {
    setUpdatingStatus(true);
    setActionError("");
    try {
      const { data } = await reviewApi.setStatus(owner, repo, id, nextStatus);
      setReviewState((prev) => ({
        ...prev,
        review: data?.review
          ? { ...prev.review, ...data.review }
          : prev.review
          ? { ...prev.review, status: nextStatus }
          : prev.review,
      }));
    } catch (err) {
      setActionError(
        err.response?.data?.error || "Failed to update review status."
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <div className="space-y-5">
      <nav className="flex items-center gap-1.5 text-xs text-slate-500">
        <Link
          to={`/${owner}/${repo}`}
          className="transition hover:text-violet-700"
        >
          {owner}/{repo}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <Link
          to={`/${owner}/${repo}/reviews`}
          className="transition hover:text-violet-700"
        >
          Reviews
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <span className="font-mono font-medium text-violet-700">#{crId}</span>
      </nav>

      {(loadError || actionError) && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError || loadError}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-white/80 bg-white/75 p-8 text-center text-sm text-slate-500">
          Loading review...
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-white/80 bg-white/75 p-5 shadow-lg shadow-slate-900/[0.04] backdrop-blur-xl">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-xl font-bold tracking-tight text-slate-900">
                    {crTitle}
                  </h2>
                  <span className="font-mono text-sm text-slate-400">
                    #{crId}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      isMerged
                        ? "border-violet-200 bg-violet-100 text-violet-700"
                        : isClosed
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : "border-emerald-200 bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    <GitMerge className="h-3.5 w-3.5" />
                    {status}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <Avatar name={authorName} size="sm" />
                  <span className="font-semibold text-slate-800">
                    {authorName}
                  </span>
                  <span>wants to merge</span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 font-mono text-[11px] text-sky-700">
                    <GitBranch className="h-3 w-3" />
                    {sourceBranch}
                  </span>
                  <span>into</span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 font-mono text-[11px] text-violet-700">
                    <GitBranch className="h-3 w-3" />
                    {targetBranch}
                  </span>
                </div>
              </div>

              {!isMerged && effectiveReview && (
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={() =>
                    handleToggleStatus(isClosed ? "OPEN" : "CLOSED")
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 disabled:opacity-60"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  {isClosed ? "Reopen review" : "Close review"}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <div className="min-w-0 space-y-5 lg:col-span-8">
              <div
                className={`rounded-2xl border bg-white/80 p-5 shadow-sm backdrop-blur-xl space-y-4 ${
                  isDiverged ? "border-amber-200" : "border-emerald-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isDiverged
                          ? "bg-amber-100 text-amber-700"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {isDiverged ? (
                        <AlertTriangle className="h-5 w-5" />
                      ) : (
                        <ShieldCheck className="h-5 w-5" />
                      )}
                    </div>
                    <div>
                      <h3
                        className={`text-base font-bold ${
                          isDiverged ? "text-amber-800" : "text-emerald-800"
                        }`}
                      >
                        {isMerged
                          ? `Merged into ${targetBranch}`
                          : isClosed
                          ? "Review is closed"
                          : isDiverged
                          ? "Branches have diverged"
                          : "Ready to fast-forward"}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {isMerged
                          ? `Change request #${crId} has been merged into ${targetBranch}.`
                          : isClosed
                          ? "Reopen this review to allow merging."
                          : isDiverged
                          ? `${targetBranch} moved since ${sourceBranch} branched. Sync and re-push before fast-forwarding.`
                          : `Merging advances ${targetBranch} to the commit pointed to by ${sourceBranch}.`}
                      </p>
                    </div>
                  </div>

                  {!isMerged && !isClosed && !isDiverged && effectiveReview && (
                    <button
                      type="button"
                      disabled={merging}
                      onClick={handleMerge}
                      className="btn-light inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-emerald-500/20 transition hover:bg-emerald-500 disabled:opacity-60"
                    >
                      <GitMerge className="h-4 w-4" />
                      {merging ? "Merging..." : "Merge"}
                    </button>
                  )}
                </div>

                {isDiverged && (
                  <TerminalSnippet
                    title="Sync locally and re-push"
                    commands={[
                      `vh pull ${owner}/${repo} ${targetBranch}`,
                      `vh switch ${sourceBranch}`,
                      `vh push ${owner}/${repo}`,
                    ]}
                  />
                )}
              </div>

              <div className="flex items-center gap-1 border-b border-slate-200/80 pb-px">
                {[
                  {
                    id: "conversation",
                    label: "Conversation",
                    icon: MessageSquare,
                    count: thread.length,
                  },
                  {
                    id: "commits",
                    label: "Commits",
                    icon: GitCommitHorizontal,
                    count: commits.length,
                  },
                  { id: "diff", label: "Diff", icon: FileDiff, count: diffs.length },
                ].map(({ id: tabId, label, icon: Icon, count }) => {
                  const active = activeTab === tabId;
                  return (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => setActiveTab(tabId)}
                      className={`relative inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium transition ${
                        active
                          ? "font-semibold text-violet-700"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{label}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] ${
                          active
                            ? "bg-violet-100 text-violet-700"
                            : "bg-slate-200/70 text-slate-600"
                        }`}
                      >
                        {count}
                      </span>
                      {active && (
                        <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-violet-600" />
                      )}
                    </button>
                  );
                })}
              </div>

              {activeTab === "conversation" && (
                <div className="space-y-4">
                  {effectiveReview?.description && (
                    <div className="rounded-2xl border border-white/80 bg-white/75 p-4 shadow-sm backdrop-blur-xl">
                      <p className="mb-1.5 text-xs font-semibold text-slate-500">
                        Summary
                      </p>
                      <p className="text-sm leading-relaxed text-slate-700">
                        {effectiveReview.description}
                      </p>
                    </div>
                  )}

                  {thread.map((msg) => {
                    const commentAuthor = getAuthorLabel(msg.author);
                    const commentBody = msg.body ?? msg.text ?? "";
                    const commentFile = msg.filePath ?? msg.file ?? null;
                    return (
                      <div
                        key={msg.id}
                        className="overflow-hidden rounded-2xl border border-white/80 bg-white/75 shadow-sm backdrop-blur-xl"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 bg-slate-50/80 px-4 py-2 text-xs">
                          <div className="flex items-center gap-2">
                            <Avatar name={commentAuthor} size="sm" />
                            <span className="font-semibold text-slate-900">
                              {commentAuthor}
                            </span>
                            {msg.createdAt && (
                              <span className="text-slate-400">
                                · {new Date(msg.createdAt).toLocaleString()}
                              </span>
                            )}
                          </div>
                          {commentFile && (
                            <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-[11px] text-sky-700">
                              {commentFile}
                            </span>
                          )}
                        </div>
                        <p className="p-4 text-sm leading-relaxed text-slate-700">
                          {commentBody}
                        </p>
                      </div>
                    );
                  })}

                  <form
                    onSubmit={handleReply}
                    className="space-y-3 rounded-2xl border border-white/80 bg-white/75 p-4 shadow-sm backdrop-blur-xl"
                  >
                    <textarea
                      rows={3}
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      placeholder="Leave a review comment on this change request..."
                      className="w-full resize-none rounded-xl border border-slate-200/80 bg-white/90 p-3 text-xs text-slate-900 placeholder-slate-400 outline-none transition focus:border-violet-500"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={submittingComment || !effectiveReview}
                        className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm shadow-violet-500/25 transition hover:bg-violet-500 disabled:opacity-60"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {submittingComment ? "Posting..." : "Comment"}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {activeTab === "commits" &&
                (commits.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center text-xs text-slate-500">
                    No commits attached to this change request yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200/70 rounded-2xl border border-white/80 bg-white/75 shadow-sm backdrop-blur-xl">
                    {commits.map((c) => {
                      const name = getAuthorLabel(c.author);
                      const commitHash = c.hash || c.id;
                      return (
                        <div
                          key={commitHash}
                          className="flex items-center justify-between gap-3 p-4 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <Avatar name={name} size="sm" />
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(
                                    `/${owner}/${repo}/commit/${commitHash}`
                                  )
                                }
                                className="block truncate text-left font-semibold text-slate-900 transition hover:text-violet-700"
                              >
                                {c.message}
                              </button>
                              <p className="mt-0.5 text-slate-500">
                                {name} · {c.date}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {c.verified && <VerifiedBadge label="verified" />}
                            <HashChip
                              hash={commitHash}
                              onClick={() =>
                                navigate(
                                  `/${owner}/${repo}/commit/${commitHash}`
                                )
                              }
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}

              {activeTab === "diff" &&
                (diffs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center text-xs text-slate-500">
                    No diffs available yet.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {diffs.map((d) => (
                      <div
                        key={d.path}
                        className="space-y-3 rounded-2xl border border-white/80 bg-white/75 p-5 text-xs shadow-sm backdrop-blur-xl"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-slate-800">
                            {d.path}
                          </span>
                          <span className="font-mono">
                            <span className="text-emerald-600">
                              +{d.additions ?? 0}
                            </span>{" "}
                            <span className="text-rose-600">
                              −{d.deletions ?? 0}
                            </span>
                          </span>
                        </div>
                        {d.patch && (
                          <pre className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono leading-relaxed text-slate-700">
                            {d.patch}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
            </div>

            <aside className="space-y-5 lg:col-span-4">
              <div className="space-y-4 rounded-2xl border border-white/80 bg-white/75 p-5 shadow-sm backdrop-blur-xl">
                <div>
                  <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Reviewers
                  </h3>
                  {reviewers.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No reviewers assigned yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {reviewers.map(({ name, username, status: rStatus }) => (
                        <div
                          key={username || name}
                          className="flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2">
                            <Avatar name={name} size="sm" />
                            <span className="font-medium text-slate-800">
                              {name}
                            </span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              rStatus === "Approved"
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {rStatus}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-200/70 pt-4">
                  <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Checks
                  </h3>
                  {checks.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No checks configured yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {checks.map((chk) => (
                        <div
                          key={chk.label}
                          className="flex items-center gap-2 text-xs text-slate-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span className="truncate">{chk.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
