import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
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
} from "lucide-react";
import AppShell from "../components/AppShell";
import {
  HashChip,
  VerifiedBadge,
  Avatar,
  TerminalSnippet,
} from "../components/DesignSystem";
import { reviewApi } from "../lib/api";

function getInitials(name = "VH") {
  return name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export default function MergeRoomPage({
  user,
  repository = null,
  changeRequest = null,
  initialThread = [],
  commits = [],
  checks = [],
  reviewers = [],
  diffs = [],
  onNavigateTab,
  onOpenCommit,
}) {
  const { owner = "", repo = "", id = "" } = useParams();
  const [activeTab, setActiveTab] = useState("conversation");
  const [loadedReview, setLoadedReview] = useState(changeRequest);
  const effectiveReview = loadedReview || changeRequest;
  // Toggle between the two readiness frames: "ready" | "diverged"
  const [readinessMode, setReadinessMode] = useState(
    effectiveReview?.diverged ? "diverged" : "ready"
  );
  const [reviewDecision, setReviewDecision] = useState("pending"); // "pending" | "approved" | "changes"
  const [merged, setMerged] = useState(Boolean(effectiveReview?.merged || effectiveReview?.status === "MERGED"));
  const [thread, setThread] = useState(initialThread);
  const [reply, setReply] = useState("");
  const [reviewError, setReviewError] = useState("");

  useEffect(() => {
    if (!owner || !repo || !id) return;
    let active = true;
    setReviewError("");
    reviewApi
      .get(owner, repo, id)
      .then(({ data }) => {
        if (active) setLoadedReview(data?.review || null);
      })
      .catch((error) => {
        if (active) setReviewError(error.response?.data?.error || "Failed to load review");
      });
    return () => {
      active = false;
    };
  }, [owner, repo, id]);

  const crId = effectiveReview?.id ?? id ?? "0";
  const crTitle = effectiveReview?.title || `Change Request #${crId}`;
  const crStatus = merged ? "Merged" : effectiveReview?.status || "Open";
  const authorName =
    effectiveReview?.author?.displayName ||
    effectiveReview?.author?.username ||
    effectiveReview?.author?.name ||
    effectiveReview?.author ||
    "Author";
  const sourceBranch = effectiveReview?.sourceBranch || "feature";
  const targetBranch = effectiveReview?.targetBranch || repository?.defaultBranch || "main";
  const repoFullName = repository?.fullName || (owner && repo ? `${owner}/${repo}` : "Repository");

  const handleReply = (e) => {
    e.preventDefault();
    if (!reply.trim()) return;
    setThread((prev) => [
      ...prev,
      {
        id: Date.now(),
        author: user?.displayName || user?.username || "Reviewer",
        role: "Reviewer",
        time: "Just now",
        file: null,
        text: reply.trim(),
      },
    ]);
    setReply("");
  };

  return (
    <AppShell
      user={user}
      repository={repository}
      activeNav="reviews"
      breadcrumb={[
        owner || repository?.owner || "owner",
        repo || repository?.name || "repo",
        "Reviews",
        `#${crId}`,
      ]}
      activeBranch={sourceBranch}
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
          onClick={() => onNavigateTab?.("reviews")}
          className="transition hover:text-violet-700"
        >
          Reviews
        </button>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <span className="font-mono font-medium text-violet-700">#{crId}</span>
      </nav>

      {/* Merge Room Header */}
      <div className="mb-5 rounded-2xl border border-white/80 bg-white/75 p-5 shadow-lg shadow-slate-900/[0.04] backdrop-blur-xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                {crTitle}
              </h1>
              <span className="font-mono text-sm text-slate-400">#{crId}</span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  merged
                    ? "border-violet-200 bg-violet-100 text-violet-700"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}
              >
                <GitMerge className="h-3.5 w-3.5" />
                {crStatus}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <Avatar name={authorName} initials={getInitials(authorName)} size="sm" />
              <span className="font-semibold text-slate-800">{authorName}</span>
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
              {effectiveReview?.opened && <span>· opened {effectiveReview.opened}</span>}
            </div>
          </div>

          {/* Readiness State Toggle */}
          <div className="inline-flex shrink-0 rounded-xl border border-slate-200/80 bg-slate-100/80 p-0.5 text-[11px]">
            <button
              onClick={() => {
                setReadinessMode("ready");
                setMerged(false);
              }}
              className={`rounded-lg px-2.5 py-1 font-medium transition ${
                readinessMode === "ready"
                  ? "bg-white text-emerald-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Fast-forward
            </button>
            <button
              onClick={() => {
                setReadinessMode("diverged");
                setMerged(false);
              }}
              className={`rounded-lg px-2.5 py-1 font-medium transition ${
                readinessMode === "diverged"
                  ? "bg-white text-amber-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Diverged
            </button>
          </div>
        </div>
      </div>

      {/* Main Content + Right Inspector Panel */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 lg:col-span-8">
          {/* Prominent Merge-Readiness Card */}
          {readinessMode === "ready" ? (
            <div className="rounded-2xl border border-emerald-200 bg-white/80 p-5 shadow-sm backdrop-blur-xl">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-emerald-800">
                      {merged ? `Merged into ${targetBranch}` : "Ready to fast-forward"}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {merged
                        ? `Change request #${crId} is now part of ${targetBranch}.`
                        : `${targetBranch} has not moved since this branch was created. Merging advances ${targetBranch} cleanly without conflicts.`}
                    </p>
                  </div>
                </div>

                {!merged && (
                  <button
                    onClick={() => setMerged(true)}
                    className="btn-light inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-emerald-500/20 transition hover:bg-emerald-500"
                  >
                    <GitMerge className="h-4 w-4" />
                    Merge
                  </button>
                )}
              </div>

              {checks.length > 0 && (
                <div className="space-y-2 border-t border-slate-200/70 pt-3.5">
                  {checks.map((chk) => (
                    <div key={chk.label} className="flex items-center gap-2 text-xs text-slate-700">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{chk.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4 rounded-2xl border border-amber-200 bg-white/80 p-5 shadow-sm backdrop-blur-xl">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-amber-800">
                    Branches have diverged
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    <span className="font-mono font-medium text-violet-700">{targetBranch}</span> moved
                    while <span className="font-mono font-medium text-sky-700">{sourceBranch}</span> was
                    updated. Merge locally, verify the bundle, and push again.
                  </p>
                </div>
              </div>

              <TerminalSnippet
                title="Merge locally & push"
                commands={[
                  "git fetch origin",
                  `git checkout ${sourceBranch}`,
                  `git merge origin/${targetBranch}`,
                  `git push origin ${sourceBranch}`,
                ]}
              />
            </div>
          )}

          {/* Merge Room Tabs */}
          <div className="flex items-center gap-1 border-b border-slate-200/80 pb-px">
            {[
              { id: "conversation", label: "Conversation", icon: MessageSquare, count: thread.length },
              { id: "commits", label: "Commits", icon: GitCommitHorizontal, count: commits.length },
              { id: "diff", label: "Diff", icon: FileDiff, count: diffs.length },
            ].map(({ id: tabId, label, icon: Icon, count }) => {
              const active = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  onClick={() => setActiveTab(tabId)}
                  className={`relative inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium transition ${
                    active ? "font-semibold text-violet-700" : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] ${
                      active ? "bg-violet-100 text-violet-700" : "bg-slate-200/70 text-slate-600"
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

          {/* Tab Panel */}
          {activeTab === "conversation" && (
            <div className="space-y-4">
              {effectiveReview?.description && (
                <div className="rounded-2xl border border-white/80 bg-white/75 p-4 shadow-sm backdrop-blur-xl">
                  <p className="mb-1.5 text-xs font-semibold text-slate-500">Summary</p>
                  <p className="text-sm leading-relaxed text-slate-700">
                    {changeRequest.description}
                  </p>
                </div>
              )}

              {thread.map((msg) => (
                <div
                  key={msg.id}
                  className="overflow-hidden rounded-2xl border border-white/80 bg-white/75 shadow-sm backdrop-blur-xl"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 bg-slate-50/80 px-4 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <Avatar name={msg.author} initials={getInitials(msg.author)} size="sm" />
                      <span className="font-semibold text-slate-900">{msg.author}</span>
                      {msg.role && (
                        <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                          {msg.role}
                        </span>
                      )}
                      <span className="text-slate-400">· {msg.time}</span>
                    </div>
                    {msg.file && (
                      <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-[11px] text-sky-700">
                        {msg.file}
                      </span>
                    )}
                  </div>
                  <p className="p-4 text-sm leading-relaxed text-slate-700">{msg.text}</p>
                </div>
              ))}

              {/* Comment & Review Action Composer */}
              <form
                onSubmit={handleReply}
                className="space-y-3 rounded-2xl border border-white/80 bg-white/75 p-4 shadow-sm backdrop-blur-xl"
              >
                <textarea
                  rows={3}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Leave a review comment on this change request..."
                  className="w-full resize-none rounded-xl border border-slate-200/80 bg-white/90 p-3 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-violet-500 transition"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setReviewDecision("approved")}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                        reviewDecision === "approved"
                          ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                          : "border-slate-200 bg-white text-slate-600 hover:border-emerald-300"
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewDecision("changes")}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                        reviewDecision === "changes"
                          ? "border-amber-300 bg-amber-50 text-amber-700"
                          : "border-slate-200 bg-white text-slate-600 hover:border-amber-300"
                      }`}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Request changes
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm shadow-violet-500/25 transition hover:bg-violet-500"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Comment
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === "commits" && (
            commits.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center text-xs text-slate-500">
                No commits attached to this change request yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70 rounded-2xl border border-white/80 bg-white/75 shadow-sm backdrop-blur-xl">
                {commits.map((c) => {
                  const name = c.author?.name || c.author || "Author";
                  return (
                    <div key={c.id} className="flex items-center justify-between gap-3 p-4 text-xs">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar name={name} initials={getInitials(name)} size="sm" />
                        <div className="min-w-0">
                          <button
                            onClick={() => onOpenCommit?.(c.id)}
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
                        <HashChip hash={c.id} onClick={() => onOpenCommit?.(c.id)} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {activeTab === "diff" && (
            diffs.length === 0 ? (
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
                      <span className="font-mono font-semibold text-slate-800">{d.path}</span>
                      <span className="font-mono">
                        <span className="text-emerald-600">+{d.additions ?? 0}</span>{" "}
                        <span className="text-rose-600">−{d.deletions ?? 0}</span>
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
            )
          )}
        </div>

        {/* Right Inspector Panel */}
        <aside className="space-y-5 lg:col-span-4">
          <div className="space-y-4 rounded-2xl border border-white/80 bg-white/75 p-5 shadow-sm backdrop-blur-xl">
            <div>
              <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Reviewers
              </h3>
              {reviewers.length === 0 ? (
                <p className="text-xs text-slate-500">No reviewers assigned yet.</p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {reviewers.map(({ name, username, status }) => (
                    <div key={username || name} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Avatar name={name} initials={getInitials(name)} size="sm" />
                        <span className="font-medium text-slate-800">{name}</span>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          status === "Approved"
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-slate-200/70 pt-4">
              <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Approvals
              </h3>
              <p className="text-xs text-slate-700">
                {reviewDecision === "changes"
                  ? "Changes requested"
                  : reviewDecision === "approved"
                  ? "Approved"
                  : `${reviewers.filter((r) => r.status === "Approved").length} of ${reviewers.length} reviewers approved`}
              </p>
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
                    <div key={chk.label} className="flex items-center gap-2 text-xs text-slate-700">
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
    </AppShell>
  );
}
