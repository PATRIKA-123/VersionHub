import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import {
  GitPullRequestDraft,
  Plus,
  MessageSquare,
  GitBranch,
  GitFork,
  CheckCircle2,
  X,
  AlertCircle,
} from "lucide-react";
import { reviewApi } from "../../lib/api";

const STATUS_FILTERS = ["ALL", "OPEN", "MERGED", "CLOSED"];

function statusBadgeClass(status = "") {
  const normalized = status.toUpperCase();
  if (normalized === "MERGED") {
    return "border-violet-200 bg-violet-100 text-violet-700";
  }
  if (normalized === "CLOSED") {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }
  return "border-emerald-200 bg-emerald-50 text-emerald-700";
}

export default function RepoReviewsTab() {
  const { owner = "", repo = "" } = useParams();
  const navigate = useNavigate();
  const { repository = null, branches = [], pushTick = 0 } = useOutletContext() || {};

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [reviewsState, setReviewsState] = useState({
    key: "",
    reviews: [],
    error: "",
  });

  const [showCreate, setShowCreate] = useState(false);
  const [openAgainstParent, setOpenAgainstParent] = useState(false);
  const [form, setForm] = useState({
    title: "",
    description: "",
    sourceBranch: "",
    targetBranch: repository?.defaultBranch || "main",
  });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const fetchKey = `${owner}/${repo}:${statusFilter}:${pushTick}`;
  const loading = !reviewsState.key.startsWith(`${owner}/${repo}:${statusFilter}:`);
  const reviews = loading ? [] : reviewsState.reviews;
  const error = loading ? "" : reviewsState.error;

  const loadReviews = useCallback(
    (activeRef = { current: true }) => {
      const param = statusFilter === "ALL" ? undefined : statusFilter;
      reviewApi
        .list(owner, repo, param)
        .then((res) => {
          if (!activeRef.current) return;
          setReviewsState({
            key: fetchKey,
            reviews: res.data?.reviews ?? [],
            error: "",
          });
        })
        .catch((err) => {
          if (!activeRef.current) return;
          setReviewsState({
            key: fetchKey,
            reviews: [],
            error: err.response?.data?.error || "Failed to load pull requests.",
          });
        });
    },
    [fetchKey, owner, repo, statusFilter]
  );

  useEffect(() => {
    const activeRef = { current: true };
    loadReviews(activeRef);
    return () => {
      activeRef.current = false;
    };
  }, [loadReviews]);

  const handleCreateReview = async (e) => {
    e.preventDefault();
    setCreateError("");
    setCreating(true);
    try {
      const parent = repository?.forkedFrom;
      const targetOwner =
        openAgainstParent && parent ? parent.owner.username : owner;
      const targetSlug = openAgainstParent && parent ? parent.slug : repo;

      const { data } = await reviewApi.create(targetOwner, targetSlug, {
        title: form.title.trim(),
        description: form.description.trim(),
        sourceBranch: form.sourceBranch.trim(),
        targetBranch:
          form.targetBranch.trim() || repository?.defaultBranch || "main",
        ...(openAgainstParent && parent
          ? { sourceRepoOwner: owner, sourceRepoSlug: repo }
          : {}),
      });

      setForm({
        title: "",
        description: "",
        sourceBranch: "",
        targetBranch: repository?.defaultBranch || "main",
      });
      setShowCreate(false);
      const prNum = data?.review?.number ?? data?.review?.id;
      if (openAgainstParent && parent && prNum) {
        navigate(`/${targetOwner}/${targetSlug}/reviews/${prNum}`);
      } else {
        loadReviews({ current: true });
      }
    } catch (err) {
      setCreateError(err.response?.data?.error || "Failed to create pull request.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/75 p-3.5 shadow-sm backdrop-blur-xl">
        <div className="inline-flex rounded-xl border border-slate-200/80 bg-slate-100/80 p-0.5 text-xs">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                statusFilter === s
                  ? "bg-white text-violet-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {s[0] + s.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {repository?.forkedFrom && (
            <button
              type="button"
              onClick={() => {
                setOpenAgainstParent(true);
                setShowCreate(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-700 transition hover:bg-violet-100"
            >
              <GitFork className="h-3.5 w-3.5" />
              Contribute to upstream
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOpenAgainstParent(false);
              setShowCreate(true);
            }}
            className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-violet-500/25 transition hover:bg-violet-500"
          >
            <Plus className="h-3.5 w-3.5" />
            New pull request
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-white/80 bg-white/75 p-8 text-center text-sm text-slate-500">
          Loading pull requests...
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-10 text-center">
          <GitPullRequestDraft className="mx-auto h-7 w-7 text-violet-500" />
          <p className="mt-2 text-sm font-semibold text-slate-800">
            No pull requests found
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Open a pull request to collaborate, review diffs live, and merge cleanly.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200/70 overflow-hidden rounded-2xl border border-white/80 bg-white/80 shadow-sm backdrop-blur-xl">
          {reviews.map((review) => {
            const prNum = review.number ?? review.id;
            const isCrossFork =
              review.sourceRepo && review.sourceRepo.id !== review.repoId;
            return (
              <Link
                key={review.id}
                to={`/${owner}/${repo}/reviews/${prNum}`}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-violet-50/40"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {review.title}
                    </span>
                    <span className="font-mono text-xs text-slate-400">
                      #{prNum}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(
                        review.status
                      )}`}
                    >
                      {review.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>
                      {review.author?.displayName ||
                        review.author?.username ||
                        owner}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 font-mono text-sky-700">
                      {isCrossFork ? (
                        <GitFork className="h-3 w-3" />
                      ) : (
                        <GitBranch className="h-3 w-3" />
                      )}
                      {isCrossFork
                        ? `${review.sourceRepo.owner.username}/${review.sourceRepo.slug}:${review.sourceBranch}`
                        : review.sourceBranch}
                    </span>
                    <span>→</span>
                    <span className="font-mono text-violet-700">
                      {review.targetBranch}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-500">
                  {review.approvalsCount > 0 && (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {review.approvalsCount}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <MessageSquare className="h-3.5 w-3.5" />
                    {review._count?.comments ?? review.comments?.length ?? 0}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {showCreate && (
        <div
          onClick={() => setShowCreate(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-white/80 bg-white/95 p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {openAgainstParent && repository?.forkedFrom
                  ? `PR to ${repository.forkedFrom.owner.username}/${repository.forkedFrom.slug}`
                  : "Open pull request"}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateReview} className="space-y-3.5">
              <label className="block text-xs font-semibold text-slate-700">
                Title
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Add authentication middleware"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900 outline-none focus:border-violet-500"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Source branch ({repo})
                  <select
                    required
                    value={form.sourceBranch}
                    onChange={(e) =>
                      setForm({ ...form, sourceBranch: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-normal text-slate-900 outline-none focus:border-violet-500"
                  >
                    <option value="">Select branch</option>
                    {branches.map((b) => (
                      <option key={b.name} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Target branch
                  {openAgainstParent ? (
                    <input
                      type="text"
                      required
                      value={form.targetBranch}
                      onChange={(e) =>
                        setForm({ ...form, targetBranch: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-normal text-slate-900 outline-none focus:border-violet-500"
                    />
                  ) : (
                    <select
                      required
                      value={form.targetBranch}
                      onChange={(e) =>
                        setForm({ ...form, targetBranch: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-normal text-slate-900 outline-none focus:border-violet-500"
                    >
                      {(branches.length > 0
                        ? branches
                        : [{ name: repository?.defaultBranch || "main" }]
                      ).map((b) => (
                        <option key={b.name} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  )}
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700">
                Description
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  placeholder="Explain what changed and why..."
                  className="mt-1 w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-900 outline-none focus:border-violet-500"
                />
              </label>

              {createError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {createError}
                </p>
              )}

              <button
                type="submit"
                disabled={creating}
                className="w-full rounded-xl bg-violet-600 py-2.5 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:opacity-60"
              >
                {creating ? "Opening pull request..." : "Open pull request"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
