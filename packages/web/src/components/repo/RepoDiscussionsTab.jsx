import { useCallback, useEffect, useMemo, useState } from "react";
import { useOutletContext, useParams } from "react-router-dom";
import { MessageSquare, Plus, ThumbsUp, Pin, X, Send, AlertCircle } from "lucide-react";
import { discussionApi } from "../../lib/api";

const CATEGORIES = ["All", "Architecture", "Show & Tell", "Q&A", "General"];

export default function RepoDiscussionsTab() {
  const { owner = "", repo = "" } = useParams();
  const { currentUser = null } = useOutletContext() || {};
  const fetchKey = `${owner}/${repo}`;

  const [state, setState] = useState({ key: "", threads: [], error: "" });
  const [category, setCategory] = useState("All");
  const [selected, setSelected] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [postingReply, setPostingReply] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [form, setForm] = useState({
    title: "",
    category: "Architecture",
    body: "",
  });

  const loading = state.key !== fetchKey;
  const threads = useMemo(
    () => (loading ? [] : state.threads),
    [loading, state.threads]
  );
  const loadError = loading ? "" : state.error;

  const loadDiscussions = useCallback(
    (activeRef = { current: true }) => {
      discussionApi
        .list(owner, repo)
        .then((res) => {
          if (!activeRef.current) return;
          setState({
            key: fetchKey,
            threads: res.data?.discussions ?? [],
            error: "",
          });
        })
        .catch((err) => {
          if (!activeRef.current) return;
          setState({
            key: fetchKey,
            threads: [],
            error: err.response?.data?.error || "Failed to load discussions.",
          });
        });
    },
    [fetchKey, owner, repo]
  );

  useEffect(() => {
    const activeRef = { current: true };
    loadDiscussions(activeRef);
    return () => {
      activeRef.current = false;
    };
  }, [loadDiscussions]);

  const visible = useMemo(() => {
    if (category === "All") return threads;
    return threads.filter((t) => t.category === category);
  }, [category, threads]);

  const handleUpvote = async (id, e) => {
    e?.stopPropagation();
    if (!currentUser) return;
    try {
      const { data } = await discussionApi.toggleUpvote(owner, repo, id);
      setState((prev) => ({
        ...prev,
        threads: prev.threads.map((t) =>
          t.id === id
            ? { ...t, upvotes: data.upvotes, upvotedByMe: data.upvotedByMe }
            : t
        ),
      }));
    } catch {
      // ignore
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setCreating(true);
    setCreateError("");
    try {
      const { data } = await discussionApi.create(owner, repo, {
        title: form.title.trim(),
        category: form.category,
        body: form.body.trim(),
      });
      if (data?.discussion) {
        setState((prev) => ({
          ...prev,
          threads: [data.discussion, ...prev.threads],
        }));
      }
      setForm({ title: "", category: "Architecture", body: "" });
      setShowCreate(false);
    } catch (err) {
      setCreateError(
        err.response?.data?.error || "Failed to create discussion."
      );
    } finally {
      setCreating(false);
    }
  };

  const handleReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim() || !selected) return;
    setPostingReply(true);
    try {
      const { data } = await discussionApi.addReply(owner, repo, selected.id, {
        text: replyText.trim(),
      });
      if (data?.reply) {
        const updateThread = (t) =>
          t.id === selected.id
            ? { ...t, replies: [...(t.replies || []), data.reply] }
            : t;
        setState((prev) => ({
          ...prev,
          threads: prev.threads.map(updateThread),
        }));
        setSelected((prev) => (prev ? updateThread(prev) : prev));
      }
      setReplyText("");
    } finally {
      setPostingReply(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
        <div className="inline-flex flex-wrap rounded-xl border border-slate-800 bg-slate-950/70 p-0.5 text-xs">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                category === c
                  ? "bg-violet-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        {currentUser && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-violet-600/25 transition hover:brightness-110"
          >
            <Plus className="h-3.5 w-3.5" />
            New discussion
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
          Loading discussions...
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 p-10 text-center">
          <MessageSquare className="mx-auto h-7 w-7 text-violet-400" />
          <p className="mt-2 text-sm font-semibold text-slate-100">
            No discussions yet
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Start an RFC, Q&amp;A, or architecture thread for {owner}/{repo}.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((thread) => (
            <div
              key={thread.id}
              onClick={() => setSelected(thread)}
              className="glass-panel cursor-pointer rounded-2xl p-5 transition hover:border-violet-500/50"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {thread.pinned && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        <Pin className="h-3 w-3" /> Pinned
                      </span>
                    )}
                    <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                      {thread.category}
                    </span>
                    <span className="font-mono text-xs text-slate-500">
                      #{thread.id}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-white">{thread.title}</h3>
                  <p className="line-clamp-2 text-xs text-slate-400">
                    {thread.body}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    @{thread.author?.username || owner} ·{" "}
                    {thread.createdAt
                      ? new Date(thread.createdAt).toLocaleDateString()
                      : ""}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => handleUpvote(thread.id, e)}
                    className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                      thread.upvotedByMe
                        ? "border-violet-500 bg-violet-600/20 text-violet-200"
                        : "border-slate-700 bg-slate-900 text-slate-200 hover:border-violet-500/50"
                    }`}
                  >
                    <ThumbsUp className="h-3.5 w-3.5 text-violet-400" />
                    {thread.upvotes ?? 0}
                  </button>
                  <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                    <MessageSquare className="h-3.5 w-3.5" />
                    {thread.replies?.length ?? 0}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <div
          onClick={() => setSelected(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-3xl border border-slate-700/80 bg-[#0d1322] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                  {selected.category}
                </span>
                <h3 className="mt-2 text-base font-bold text-white">
                  {selected.title}
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  @{selected.author?.username || owner} ·{" "}
                  {selected.createdAt
                    ? new Date(selected.createdAt).toLocaleString()
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-xs leading-relaxed text-slate-300">
              {selected.body || "No additional details."}
            </p>

            <div className="space-y-2 border-t border-slate-800 pt-4">
              {(selected.replies || []).map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs"
                >
                  <p className="font-semibold text-slate-200">
                    @{r.author?.username || "user"}{" "}
                    <span className="font-normal text-slate-500">
                      · {r.createdAt ? new Date(r.createdAt).toLocaleString() : ""}
                    </span>
                  </p>
                  <p className="mt-1 text-slate-300">{r.text}</p>
                </div>
              ))}

              {currentUser && (
                <form onSubmit={handleReply} className="flex gap-2 pt-2">
                  <input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a reply..."
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 outline-none focus:border-violet-500"
                  />
                  <button
                    type="submit"
                    disabled={postingReply}
                    className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Reply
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
              <h3 className="text-base font-bold text-white">Start discussion</h3>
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
                  placeholder="Topic title..."
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-normal text-slate-100 outline-none focus:border-violet-500"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-300">
                Category
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-normal text-slate-100 outline-none focus:border-violet-500"
                >
                  {CATEGORIES.filter((c) => c !== "All").map((c) => (
                    <option key={c} value={c} className="bg-slate-900">
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-300">
                Body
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
                {creating ? "Publishing..." : "Publish discussion"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
