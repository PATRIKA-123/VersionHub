import { useCallback, useEffect, useMemo, useState } from "react";
import { useOutletContext, useParams } from "react-router-dom";
import {
  CircleDot,
  Plus,
  Search,
  MessageSquare,
  CheckCircle2,
  X,
  Send,
  AlertCircle,
} from "lucide-react";
import { issueApi } from "../../lib/api";
import { StatusBadge } from "../ui/DesignSystem";

export default function RepoIssuesTab() {
  const { owner = "", repo = "" } = useParams();
  const { currentUser = null } = useOutletContext() || {};
  const fetchKey = `${owner}/${repo}`;

  const [issuesState, setIssuesState] = useState({
    key: "",
    issues: [],
    error: "",
  });
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [reply, setReply] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [form, setForm] = useState({ title: "", labels: "enhancement", body: "" });

  const loading = issuesState.key !== fetchKey;
  const issues = useMemo(
    () => (loading ? [] : issuesState.issues),
    [loading, issuesState.issues]
  );
  const loadError = loading ? "" : issuesState.error;

  const loadIssues = useCallback(
    (activeRef = { current: true }) => {
      issueApi
        .list(owner, repo)
        .then((res) => {
          if (!activeRef.current) return;
          setIssuesState({
            key: fetchKey,
            issues: res.data?.issues ?? [],
            error: "",
          });
        })
        .catch((err) => {
          if (!activeRef.current) return;
          setIssuesState({
            key: fetchKey,
            issues: [],
            error: err.response?.data?.error || "Failed to load issues.",
          });
        });
    },
    [fetchKey, owner, repo]
  );

  useEffect(() => {
    const activeRef = { current: true };
    loadIssues(activeRef);
    return () => {
      activeRef.current = false;
    };
  }, [loadIssues]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((issue) => {
      const matchesStatus =
        statusFilter === "ALL" || issue.status === statusFilter;
      const matchesQ =
        !q ||
        issue.title.toLowerCase().includes(q) ||
        (issue.labels || []).some((l) => l.toLowerCase().includes(q));
      return matchesStatus && matchesQ;
    });
  }, [issues, search, statusFilter]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setCreating(true);
    setCreateError("");
    try {
      const { data } = await issueApi.create(owner, repo, {
        title: form.title.trim(),
        labels: form.labels,
        body: form.body.trim(),
      });
      if (data?.issue) {
        setIssuesState((prev) => ({
          ...prev,
          issues: [data.issue, ...prev.issues],
        }));
      }
      setForm({ title: "", labels: "enhancement", body: "" });
      setShowCreate(false);
    } catch (err) {
      setCreateError(err.response?.data?.error || "Failed to create issue.");
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (issue) => {
    const nextStatus = issue.status === "OPEN" ? "CLOSED" : "OPEN";
    try {
      const { data } = await issueApi.setStatus(owner, repo, issue.id, nextStatus);
      const updated = data?.issue || { ...issue, status: nextStatus };
      setIssuesState((prev) => ({
        ...prev,
        issues: prev.issues.map((i) => (i.id === issue.id ? updated : i)),
      }));
      setSelectedIssue(updated);
    } catch {
      // ignore
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!reply.trim() || !selectedIssue) return;
    setPostingComment(true);
    try {
      const { data } = await issueApi.addComment(owner, repo, selectedIssue.id, {
        text: reply.trim(),
      });
      if (data?.comment) {
        const updateIssue = (i) =>
          i.id === selectedIssue.id
            ? {
                ...i,
                comments: [...(i.comments || []), data.comment],
                _count: {
                  comments: (i._count?.comments ?? i.comments?.length ?? 0) + 1,
                },
              }
            : i;
        setIssuesState((prev) => ({
          ...prev,
          issues: prev.issues.map(updateIssue),
        }));
        setSelectedIssue((prev) => (prev ? updateIssue(prev) : prev));
      }
      setReply("");
    } finally {
      setPostingComment(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/70 p-0.5 text-xs">
            {["ALL", "OPEN", "CLOSED"].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${
                  statusFilter === s
                    ? "bg-violet-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {s[0] + s.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter issues..."
              className="rounded-xl border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-violet-500"
            />
          </div>
        </div>

        {currentUser && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-violet-600/25 transition hover:brightness-110"
          >
            <Plus className="h-3.5 w-3.5" />
            New issue
          </button>
        )}
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {loading ? (
        <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-400">
          Loading issues...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 p-10 text-center">
          <CircleDot className="mx-auto h-7 w-7 text-violet-400" />
          <p className="mt-2 text-sm font-semibold text-slate-100">
            No issues found
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Track bugs, engine enhancements, and tasks for {owner}/{repo}.
          </p>
        </div>
      ) : (
        <div className="glass-panel divide-y divide-slate-800/80 overflow-hidden rounded-2xl">
          {filtered.map((issue) => (
            <button
              key={issue.id}
              type="button"
              onClick={() => setSelectedIssue(issue)}
              className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-800/40"
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <CircleDot
                    className={`h-4 w-4 shrink-0 ${
                      issue.status === "OPEN" ? "text-emerald-400" : "text-rose-400"
                    }`}
                  />
                  <span className="text-sm font-semibold text-slate-100">
                    {issue.title}
                  </span>
                  <span className="font-mono text-xs text-slate-500">
                    #{issue.id}
                  </span>
                  <StatusBadge status={issue.status} />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span>
                    opened{" "}
                    {issue.createdAt
                      ? new Date(issue.createdAt).toLocaleDateString()
                      : ""}{" "}
                    by @{issue.author?.username || owner}
                  </span>
                  {(issue.labels || []).map((label) => (
                    <span
                      key={label}
                      className="rounded-md border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 font-mono text-[10px] text-violet-300"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </div>

              <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                <MessageSquare className="h-3.5 w-3.5" />
                {issue._count?.comments ?? issue.comments?.length ?? 0}
              </span>
            </button>
          ))}
        </div>
      )}

      {selectedIssue && (
        <div
          onClick={() => setSelectedIssue(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-3xl border border-slate-700/80 bg-[#0d1322] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={selectedIssue.status} />
                  <span className="font-mono text-xs text-slate-400">
                    #{selectedIssue.id}
                  </span>
                </div>
                <h3 className="mt-2 text-base font-bold text-white">
                  {selectedIssue.title}
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  @{selectedIssue.author?.username || owner} ·{" "}
                  {selectedIssue.createdAt
                    ? new Date(selectedIssue.createdAt).toLocaleString()
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIssue(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-xs leading-relaxed text-slate-300">
              {selectedIssue.body || "No additional details provided."}
            </p>

            {currentUser && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => handleToggleStatus(selectedIssue)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-violet-500/50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  {selectedIssue.status === "OPEN" ? "Close issue" : "Reopen issue"}
                </button>
              </div>
            )}

            <div className="space-y-2 border-t border-slate-800 pt-4">
              {(selectedIssue.comments || []).map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs"
                >
                  <p className="font-semibold text-slate-200">
                    @{c.author?.username || "user"}{" "}
                    <span className="font-normal text-slate-500">
                      · {c.createdAt ? new Date(c.createdAt).toLocaleString() : ""}
                    </span>
                  </p>
                  <p className="mt-1 text-slate-300">{c.text}</p>
                </div>
              ))}

              {currentUser && (
                <form onSubmit={handleAddComment} className="flex gap-2 pt-2">
                  <input
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="Add a comment..."
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 outline-none focus:border-violet-500"
                  />
                  <button
                    type="submit"
                    disabled={postingComment}
                    className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Post
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <div
          onClick={() => setShowCreate(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-700/80 bg-[#0d1322] p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Open new issue</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5">
              <label className="block text-xs font-semibold text-slate-300">
                Title
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Describe the issue or feature..."
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-normal text-slate-100 outline-none focus:border-violet-500"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-300">
                Labels (comma separated)
                <input
                  value={form.labels}
                  onChange={(e) => setForm({ ...form, labels: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs font-normal text-slate-100 outline-none focus:border-violet-500"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-300">
                Description
                <textarea
                  rows={3}
                  value={form.body}
                  onChange={(e) => setForm({ ...form, body: e.target.value })}
                  className="mt-1 w-full resize-none rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-normal text-slate-100 outline-none focus:border-violet-500"
                />
              </label>
              {createError && (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {createError}
                </p>
              )}
              <button
                type="submit"
                disabled={creating}
                className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 py-2.5 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60"
              >
                {creating ? "Submitting..." : "Submit issue"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
