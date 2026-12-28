import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import {
  ChevronRight,
  GitBranch,
  GitFork,
  GitMerge,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  MessageSquare,
  MessageSquarePlus,
  GitCommitHorizontal,
  FileDiff,
  Send,
  AlertCircle,
  Users,
  Check,
  CornerDownRight,
} from "lucide-react";
import {
  HashChip,
  VerifiedBadge,
  Avatar,
  TerminalSnippet,
} from "../components/ui/DesignSystem";
import { reviewApi } from "../lib/api";
import { getSocket } from "../lib/socket";

function getAuthorLabel(author, fallback = "Author") {
  if (!author) return fallback;
  if (typeof author === "string") return author;
  return author.displayName || author.username || author.name || fallback;
}

export default function MergeRoomPage() {
  const { owner = "", repo = "", id = "" } = useParams();
  const navigate = useNavigate();
  const { repository = null, refreshRepo } = useOutletContext() || {};

  const [activeTab, setActiveTab] = useState("conversation");
  const [reply, setReply] = useState("");
  const [actionError, setActionError] = useState("");
  const [mergeStrategy, setMergeStrategy] = useState("merge"); // merge | squash | ff
  const [merging, setMerging] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [submittingDecision, setSubmittingDecision] = useState(false);

  // Real-time collaboration state
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]);
  const typingTimerRef = useRef(null);

  // Inline diff comment composer
  const [inlineTarget, setInlineTarget] = useState(null); // { filePath, lineNumber, side }
  const [inlineText, setInlineText] = useState("");
  const [replyParentId, setReplyParentId] = useState(null);
  const [threadReplyText, setThreadReplyText] = useState("");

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
            error: error.response?.data?.error || "Failed to load pull request",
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

  // Real-time Socket.IO room (presence, typing, live comments, decisions, merges)
  const repoId = effectiveReview?.repoId || repository?.id || "";
  const prNumber = effectiveReview?.number ?? id;

  useEffect(() => {
    if (!owner || !repo || !id) return;
    const socket = getSocket();
    socket.emit("review:join", { owner, repo, reviewId: prNumber });

    const onPresence = (users) => setOnlineUsers(Array.isArray(users) ? users : []);
    const onTyping = (payload) => {
      if (!payload?.username) return;
      setTypingUsers((prev) => {
        const rest = prev.filter((u) => u.username !== payload.username);
        return payload.isTyping ? [...rest, payload] : rest;
      });
    };
    const onCommentCreated = ({ comment } = {}) => {
      if (!comment) return;
      setReviewState((prev) => {
        if (!prev.review) return prev;
        const exists = (prev.review.comments ?? []).some((c) => c.id === comment.id);
        if (exists) return prev;
        return {
          ...prev,
          review: {
            ...prev.review,
            comments: [...(prev.review.comments ?? []), comment],
          },
        };
      });
    };
    const onCommentUpdated = ({ comment } = {}) => {
      if (!comment) return;
      setReviewState((prev) => {
        if (!prev.review) return prev;
        return {
          ...prev,
          review: {
            ...prev.review,
            comments: (prev.review.comments ?? []).map((c) =>
              c.id === comment.id ? comment : c
            ),
          },
        };
      });
    };
    const onDecisionCreated = (payload) => {
      if (!payload) return;
      setReviewState((prev) =>
        prev.review
          ? {
              ...prev,
              review: {
                ...prev.review,
                reviewers: payload.reviewers ?? prev.review.reviewers,
                approvalsCount: payload.approvalsCount ?? prev.review.approvalsCount,
                changesRequestedCount:
                  payload.changesRequestedCount ?? prev.review.changesRequestedCount,
              },
            }
          : prev
      );
    };
    const onStatus = ({ review } = {}) => {
      if (!review) return;
      setReviewState((prev) =>
        prev.review ? { ...prev, review: { ...prev.review, ...review } } : prev
      );
    };
    const onMerged = ({ review } = {}) => {
      if (!review) return;
      setReviewState((prev) =>
        prev.review
          ? {
              ...prev,
              review: {
                ...prev.review,
                ...review,
                status: "MERGED",
                mergeStatus: { state: "merged", canFastForward: false, conflictFiles: [] },
              },
            }
          : prev
      );
      refreshRepo?.();
    };

    socket.on("presence:update", onPresence);
    socket.on("typing:update", onTyping);
    socket.on("comment:created", onCommentCreated);
    socket.on("comment:updated", onCommentUpdated);
    socket.on("decision:created", onDecisionCreated);
    socket.on("review:status", onStatus);
    socket.on("review:merged", onMerged);

    return () => {
      socket.emit("review:leave", { repoId, reviewId: prNumber });
      socket.off("presence:update", onPresence);
      socket.off("typing:update", onTyping);
      socket.off("comment:created", onCommentCreated);
      socket.off("comment:updated", onCommentUpdated);
      socket.off("decision:created", onDecisionCreated);
      socket.off("review:status", onStatus);
      socket.off("review:merged", onMerged);
    };
  }, [id, owner, prNumber, refreshRepo, repo, repoId]);

  const emitTyping = (isTyping) => {
    if (!repoId || !prNumber) return;
    getSocket().emit("review:typing", { repoId, reviewId: prNumber, isTyping });
  };

  const handleReplyInput = (val) => {
    setReply(val);
    emitTyping(Boolean(val.trim()));
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => emitTyping(false), 1800);
  };

  const status = (effectiveReview?.status || "OPEN").toUpperCase();
  const isMerged = status === "MERGED";
  const isClosed = status === "CLOSED";
  const mergeStatus = effectiveReview?.mergeStatus || {};
  const isConflict = mergeStatus.state === "conflict" && !isMerged && !isClosed;
  const conflictFiles = mergeStatus.conflictFiles ?? [];
  const allComments = useMemo(
    () => effectiveReview?.comments ?? [],
    [effectiveReview?.comments]
  );
  const topLevelComments = useMemo(
    () => allComments.filter((c) => !c.parentId),
    [allComments]
  );
  const repliesByParent = useMemo(() => {
    const map = new Map();
    for (const c of allComments) {
      if (!c.parentId) continue;
      if (!map.has(c.parentId)) map.set(c.parentId, []);
      map.get(c.parentId).push(c);
    }
    return map;
  }, [allComments]);
  const inlineCommentsByLine = useMemo(() => {
    const map = new Map();
    for (const c of topLevelComments) {
      if (!c.file || !c.lineNumber) continue;
      const key = `${c.file}:${c.side || "new"}:${c.lineNumber}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(c);
    }
    return map;
  }, [topLevelComments]);

  const reviewers = effectiveReview?.reviewers ?? [];
  const checks = effectiveReview?.checks ?? [];
  const crNum = effectiveReview?.number ?? effectiveReview?.id ?? id;
  const crTitle = effectiveReview?.title || `Pull Request #${crNum}`;
  const authorName = getAuthorLabel(effectiveReview?.author);
  const sourceBranch = effectiveReview?.sourceBranch || "feature";
  const targetBranch =
    effectiveReview?.targetBranch || repository?.defaultBranch || "main";
  const isCrossFork =
    effectiveReview?.sourceRepo &&
    effectiveReview.sourceRepo.id !== effectiveReview.repoId;

  const postComment = async (payload) => {
    const { data } = await reviewApi.addComment(owner, repo, prNumber, payload);
    if (data?.comment) {
      setReviewState((prev) => {
        if (!prev.review) return prev;
        const exists = (prev.review.comments ?? []).some(
          (c) => c.id === data.comment.id
        );
        if (exists) return prev;
        return {
          ...prev,
          review: {
            ...prev.review,
            comments: [...(prev.review.comments ?? []), data.comment],
          },
        };
      });
    }
  };

  const handleReply = async (e) => {
    e.preventDefault();
    const text = reply.trim();
    if (!text) return;
    setSubmittingComment(true);
    setActionError("");
    emitTyping(false);
    try {
      await postComment({ body: text });
      setReply("");
    } catch (err) {
      setActionError(err.response?.data?.error || "Failed to post comment.");
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleInlineSubmit = async (e) => {
    e.preventDefault();
    if (!inlineTarget || !inlineText.trim()) return;
    setActionError("");
    try {
      await postComment({
        body: inlineText.trim(),
        filePath: inlineTarget.filePath,
        lineNumber: inlineTarget.lineNumber,
        side: inlineTarget.side,
      });
      setInlineText("");
      setInlineTarget(null);
    } catch (err) {
      setActionError(err.response?.data?.error || "Failed to post line comment.");
    }
  };

  const handleThreadReply = async (parentId) => {
    if (!threadReplyText.trim()) return;
    setActionError("");
    try {
      await postComment({ body: threadReplyText.trim(), parentId });
      setThreadReplyText("");
      setReplyParentId(null);
    } catch (err) {
      setActionError(err.response?.data?.error || "Failed to reply to thread.");
    }
  };

  const handleToggleResolve = async (comment) => {
    setActionError("");
    try {
      const { data } = await reviewApi.resolveComment(
        owner,
        repo,
        prNumber,
        comment.id,
        !comment.resolved
      );
      if (data?.comment) {
        setReviewState((prev) =>
          prev.review
            ? {
                ...prev,
                review: {
                  ...prev.review,
                  comments: (prev.review.comments ?? []).map((c) =>
                    c.id === data.comment.id ? data.comment : c
                  ),
                },
              }
            : prev
        );
      }
    } catch (err) {
      setActionError(err.response?.data?.error || "Failed to update thread.");
    }
  };

  const handleDecision = async (state) => {
    setSubmittingDecision(true);
    setActionError("");
    try {
      const { data } = await reviewApi.submitDecision(owner, repo, prNumber, {
        state,
        body: reply.trim(),
      });
      setReviewState((prev) =>
        prev.review
          ? {
              ...prev,
              review: {
                ...prev.review,
                reviewers: data.reviewers ?? prev.review.reviewers,
                approvalsCount: data.approvalsCount ?? prev.review.approvalsCount,
                changesRequestedCount:
                  data.changesRequestedCount ?? prev.review.changesRequestedCount,
              },
            }
          : prev
      );
      if (reply.trim()) setReply("");
    } catch (err) {
      setActionError(err.response?.data?.error || "Failed to submit review.");
    } finally {
      setSubmittingDecision(false);
    }
  };

  const handleMerge = async () => {
    setMerging(true);
    setActionError("");
    try {
      const { data } = await reviewApi.merge(owner, repo, prNumber, mergeStrategy);
      setReviewState((prev) => ({
        ...prev,
        review: data?.review
          ? {
              ...prev.review,
              ...data.review,
              status: "MERGED",
              mergeStatus: { state: "merged", canFastForward: false, conflictFiles: [] },
            }
          : prev.review,
      }));
      refreshRepo?.();
    } catch (err) {
      setActionError(err.response?.data?.error || "Failed to merge pull request.");
    } finally {
      setMerging(false);
    }
  };

  const handleToggleStatus = async (nextStatus) => {
    setUpdatingStatus(true);
    setActionError("");
    try {
      const { data } = await reviewApi.setStatus(owner, repo, prNumber, nextStatus);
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
        err.response?.data?.error || "Failed to update pull request status."
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const renderThreadCard = (msg) => {
    const commentAuthor = getAuthorLabel(msg.author);
    const commentBody = msg.body ?? msg.text ?? "";
    const commentFile = msg.filePath ?? msg.file ?? null;
    const replies = repliesByParent.get(msg.id) ?? [];

    return (
      <div
        key={msg.id}
        className={`overflow-hidden rounded-2xl border bg-white/80 shadow-sm backdrop-blur-xl ${
          msg.resolved ? "border-emerald-200/80 opacity-80" : "border-white/80"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 bg-slate-50/80 px-4 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Avatar name={commentAuthor} size="sm" />
            <span className="font-semibold text-slate-900">{commentAuthor}</span>
            {msg.createdAt && (
              <span className="text-slate-400">
                · {new Date(msg.createdAt).toLocaleString()}
              </span>
            )}
            {msg.resolved && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                <Check className="h-2.5 w-2.5" /> Resolved
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {commentFile && (
              <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-[11px] text-sky-700">
                {commentFile}
                {msg.lineNumber ? `:${msg.lineNumber}` : ""}
              </span>
            )}
            <button
              type="button"
              onClick={() => handleToggleResolve(msg)}
              className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-emerald-300 hover:text-emerald-700"
            >
              {msg.resolved ? "Unresolve" : "Resolve"}
            </button>
          </div>
        </div>

        <p className="p-4 text-sm leading-relaxed text-slate-700">{commentBody}</p>

        {replies.length > 0 && (
          <div className="space-y-2 border-t border-slate-200/60 bg-slate-50/50 px-4 py-3">
            {replies.map((r) => (
              <div key={r.id} className="flex items-start gap-2 text-xs">
                <CornerDownRight className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <div className="flex-1 rounded-xl border border-slate-200/80 bg-white px-3 py-2">
                  <span className="font-semibold text-slate-900">
                    {getAuthorLabel(r.author)}
                  </span>{" "}
                  <span className="text-slate-600">{r.body ?? r.text}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-slate-200/50 px-4 py-2">
          {replyParentId === msg.id ? (
            <div className="flex items-center gap-2">
              <input
                autoFocus
                value={threadReplyText}
                onChange={(e) => setThreadReplyText(e.target.value)}
                placeholder="Reply to this thread..."
                className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs outline-none focus:border-violet-500"
              />
              <button
                type="button"
                onClick={() => handleThreadReply(msg.id)}
                className="rounded-lg bg-violet-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-violet-500"
              >
                Reply
              </button>
              <button
                type="button"
                onClick={() => setReplyParentId(null)}
                className="text-[11px] text-slate-500 hover:text-slate-800"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setReplyParentId(msg.id)}
              className="text-[11px] font-medium text-violet-600 hover:underline"
            >
              Reply in thread
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <nav className="flex items-center gap-1.5 text-xs text-slate-500">
        <Link to={`/${owner}/${repo}`} className="transition hover:text-violet-700">
          {owner}/{repo}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <Link
          to={`/${owner}/${repo}/reviews`}
          className="transition hover:text-violet-700"
        >
          Pull Requests
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <span className="font-mono font-medium text-violet-700">#{crNum}</span>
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
          Loading pull request...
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
                  <span className="font-mono text-sm text-slate-400">#{crNum}</span>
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
                  <span className="font-semibold text-slate-800">{authorName}</span>
                  <span>wants to merge</span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 font-mono text-[11px] text-sky-700">
                    {isCrossFork ? (
                      <GitFork className="h-3 w-3" />
                    ) : (
                      <GitBranch className="h-3 w-3" />
                    )}
                    {isCrossFork
                      ? `${effectiveReview.sourceRepo.owner.username}/${effectiveReview.sourceRepo.slug}:${sourceBranch}`
                      : sourceBranch}
                  </span>
                  <span>into</span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 font-mono text-[11px] text-violet-700">
                    <GitBranch className="h-3 w-3" />
                    {targetBranch}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {onlineUsers.length > 0 && (
                  <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] text-sky-800">
                    <Users className="h-3.5 w-3.5" />
                    <div className="flex -space-x-1.5">
                      {onlineUsers.slice(0, 4).map((u) => (
                        <Avatar key={u.id || u.username} name={u.displayName || u.username} size="sm" />
                      ))}
                    </div>
                    <span className="font-medium">{onlineUsers.length} live</span>
                  </div>
                )}

                {!isMerged && effectiveReview && (
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => handleToggleStatus(isClosed ? "OPEN" : "CLOSED")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 disabled:opacity-60"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {isClosed ? "Reopen" : "Close"}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <div className="min-w-0 space-y-5 lg:col-span-8">
              {/* Merge Box with Real Git Strategies & Conflict Detection */}
              <div
                className={`space-y-4 rounded-2xl border bg-white/80 p-5 shadow-sm backdrop-blur-xl ${
                  isConflict ? "border-amber-200" : "border-emerald-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isConflict
                          ? "bg-amber-100 text-amber-700"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {isConflict ? (
                        <AlertTriangle className="h-5 w-5" />
                      ) : (
                        <ShieldCheck className="h-5 w-5" />
                      )}
                    </div>
                    <div>
                      <h3
                        className={`text-base font-bold ${
                          isConflict ? "text-amber-800" : "text-emerald-800"
                        }`}
                      >
                        {isMerged
                          ? `Merged into ${targetBranch}${
                              effectiveReview?.mergeStrategy
                                ? ` (${effectiveReview.mergeStrategy})`
                                : ""
                            }`
                          : isClosed
                          ? "Pull request is closed"
                          : isConflict
                          ? "This branch has conflicts that must be resolved"
                          : mergeStatus.state === "fast_forward"
                          ? "Ready for clean fast-forward or merge"
                          : "Ready to merge cleanly"}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {isMerged
                          ? `Merge commit: ${
                              effectiveReview?.mergeCommitHash?.slice(0, 8) || "synced"
                            }`
                          : isConflict
                          ? `Conflicting files: ${
                              conflictFiles.length > 0
                                ? conflictFiles.join(", ")
                                : "check locally"
                            }`
                          : "Three-way Git merge verified with zero conflicts."}
                      </p>
                    </div>
                  </div>

                  {!isMerged && !isClosed && !isConflict && effectiveReview && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={mergeStrategy}
                        onChange={(e) => setMergeStrategy(e.target.value)}
                        aria-label="Merge strategy"
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-emerald-500"
                      >
                        <option value="merge">Merge commit</option>
                        <option value="squash">Squash &amp; merge</option>
                        <option value="ff" disabled={!mergeStatus.canFastForward}>
                          Fast-forward only
                        </option>
                      </select>
                      <button
                        type="button"
                        disabled={merging}
                        onClick={handleMerge}
                        className="btn-light inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-emerald-500/20 transition hover:bg-emerald-500 disabled:opacity-60"
                      >
                        <GitMerge className="h-4 w-4" />
                        {merging ? "Merging..." : "Merge"}
                      </button>
                    </div>
                  )}
                </div>

                {isConflict && (
                  <TerminalSnippet
                    title="Resolve conflicts in VS Code or terminal"
                    commands={[
                      `git fetch origin`,
                      `git checkout ${sourceBranch}`,
                      `git merge origin/${targetBranch}`,
                      `# resolve conflicts, stage & commit`,
                      `git push origin ${sourceBranch}`,
                    ]}
                  />
                )}
              </div>

              {/* Tabs */}
              <div className="flex items-center gap-1 border-b border-slate-200/80 pb-px">
                {[
                  {
                    id: "conversation",
                    label: "Conversation",
                    icon: MessageSquare,
                    count: topLevelComments.length,
                  },
                  {
                    id: "commits",
                    label: "Commits",
                    icon: GitCommitHorizontal,
                    count: commits.length,
                  },
                  {
                    id: "diff",
                    label: "Files changed",
                    icon: FileDiff,
                    count: diffs.length,
                  },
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

                  {topLevelComments.map(renderThreadCard)}

                  {typingUsers.length > 0 && (
                    <p className="text-xs italic text-slate-500">
                      {typingUsers.map((u) => u.displayName || u.username).join(", ")}{" "}
                      {typingUsers.length === 1 ? "is" : "are"} typing...
                    </p>
                  )}

                  <form
                    onSubmit={handleReply}
                    className="space-y-3 rounded-2xl border border-white/80 bg-white/75 p-4 shadow-sm backdrop-blur-xl"
                  >
                    <textarea
                      rows={3}
                      value={reply}
                      onChange={(e) => handleReplyInput(e.target.value)}
                      placeholder="Leave a review comment (updates live for everyone in this room)..."
                      className="w-full resize-none rounded-xl border border-slate-200/80 bg-white/90 p-3 text-xs text-slate-900 placeholder-slate-400 outline-none transition focus:border-violet-500"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={submittingDecision || !effectiveReview}
                          onClick={() => handleDecision("APPROVED")}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={submittingDecision || !effectiveReview}
                          onClick={() => handleDecision("CHANGES_REQUESTED")}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Request changes
                        </button>
                      </div>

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
                    No unique commits between {targetBranch} and {sourceBranch}.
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
                                  navigate(`/${owner}/${repo}/commit/${commitHash}`)
                                }
                                className="block truncate text-left font-semibold text-slate-900 transition hover:text-violet-700"
                              >
                                {c.message}
                              </button>
                              <p className="mt-0.5 text-slate-500">
                                {name}
                                {c.timestamp || c.date
                                  ? ` · ${new Date(c.timestamp || c.date).toLocaleString()}`
                                  : ""}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {c.verified && <VerifiedBadge label="verified" />}
                            <HashChip
                              hash={commitHash}
                              onClick={() =>
                                navigate(`/${owner}/${repo}/commit/${commitHash}`)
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
                    No file differences found.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {diffs.map((d) => (
                      <div
                        key={d.path}
                        className="overflow-hidden rounded-2xl border border-white/80 bg-white/80 text-xs shadow-sm backdrop-blur-xl"
                      >
                        <div className="flex items-center justify-between border-b border-slate-200/70 bg-slate-50/80 px-4 py-3">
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

                        <div className="overflow-x-auto bg-white font-mono leading-6">
                          {(d.lines ?? []).map((line, idx) => {
                            if (line.type === "hunk") {
                              return (
                                <div
                                  key={idx}
                                  className="border-y border-violet-100 bg-violet-50/70 px-4 py-1 text-[11px] text-violet-700"
                                >
                                  {line.text}
                                </div>
                              );
                            }
                            const side = line.type === "del" ? "old" : "new";
                            const lineNum = side === "old" ? line.oldNum : line.newNum;
                            const lineKey = `${d.path}:${side}:${lineNum}`;
                            const attached = inlineCommentsByLine.get(lineKey) ?? [];
                            const isTarget =
                              inlineTarget?.filePath === d.path &&
                              inlineTarget?.lineNumber === lineNum &&
                              inlineTarget?.side === side;

                            const rowBg =
                              line.type === "add"
                                ? "bg-emerald-50/90 text-emerald-900"
                                : line.type === "del"
                                ? "bg-rose-50/90 text-rose-900"
                                : "text-slate-700";

                            return (
                              <div key={idx}>
                                <div className={`group flex items-stretch ${rowBg}`}>
                                  <span className="w-10 shrink-0 select-none px-2 text-right text-slate-400">
                                    {line.oldNum ?? ""}
                                  </span>
                                  <span className="w-10 shrink-0 select-none border-r border-slate-200/80 px-2 text-right text-slate-400">
                                    {line.newNum ?? ""}
                                  </span>
                                  <div className="relative flex-1 whitespace-pre px-3">
                                    {lineNum && (
                                      <button
                                        type="button"
                                        title={`Comment on line ${lineNum}`}
                                        onClick={() => {
                                          setInlineTarget({ filePath: d.path, lineNumber: lineNum, side });
                                          setInlineText("");
                                        }}
                                        className="absolute -left-2.5 top-1 flex h-4 w-4 items-center justify-center rounded bg-violet-600 text-white opacity-0 shadow transition group-hover:opacity-100"
                                      >
                                        <MessageSquarePlus className="h-3 w-3" />
                                      </button>
                                    )}
                                    <span className="inline-block w-4 select-none opacity-60">
                                      {line.type === "add"
                                        ? "+"
                                        : line.type === "del"
                                        ? "−"
                                        : " "}
                                    </span>
                                    {line.text}
                                  </div>
                                </div>

                                {attached.length > 0 && (
                                  <div className="space-y-2 border-y border-slate-200 bg-slate-50/80 p-3 font-sans">
                                    {attached.map(renderThreadCard)}
                                  </div>
                                )}

                                {isTarget && (
                                  <form
                                    onSubmit={handleInlineSubmit}
                                    className="flex flex-wrap items-center gap-2 border-y border-violet-200 bg-violet-50/50 p-3 font-sans"
                                  >
                                    <input
                                      autoFocus
                                      value={inlineText}
                                      onChange={(e) => setInlineText(e.target.value)}
                                      placeholder={`Comment on ${d.path}:${lineNum}...`}
                                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-violet-500"
                                    />
                                    <button
                                      type="submit"
                                      className="rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
                                    >
                                      Add comment
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setInlineTarget(null)}
                                      className="px-2 text-xs text-slate-500 hover:text-slate-800"
                                    >
                                      Cancel
                                    </button>
                                  </form>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
            </div>

            {/* Right Sidebar */}
            <aside className="space-y-5 lg:col-span-4">
              <div className="space-y-4 rounded-2xl border border-white/80 bg-white/75 p-5 shadow-sm backdrop-blur-xl">
                <div>
                  <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Reviewers
                  </h3>
                  {reviewers.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No reviews submitted yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {reviewers.map(({ username, name, status: rStatus }) => (
                        <div
                          key={username}
                          className="flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2">
                            <Avatar name={name} size="sm" />
                            <span className="font-medium text-slate-800">{name}</span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              rStatus === "Approved"
                                ? "bg-emerald-100 text-emerald-700"
                                : rStatus === "Changes requested"
                                ? "bg-amber-100 text-amber-800"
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
                    <p className="text-xs text-slate-500">No checks configured yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {checks.map((chk) => (
                        <div
                          key={chk.label}
                          className="flex items-center gap-2 text-xs text-slate-700"
                        >
                          {chk.ok === false ? (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          )}
                          <span>{chk.label}</span>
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
