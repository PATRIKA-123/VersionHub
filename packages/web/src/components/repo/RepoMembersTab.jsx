import { useCallback, useEffect, useState } from "react";
import { useOutletContext, useParams } from "react-router-dom";
import { Users, UserPlus, Trash2, AlertCircle } from "lucide-react";
import { api, repoApi } from "../../lib/api";
import { Avatar } from "../ui/DesignSystem";

export default function RepoMembersTab() {
  const { owner = "", repo = "" } = useParams();
  const { repository = null, currentUser = null } = useOutletContext() || {};
  const isOwner = Boolean(
    currentUser?.id && repository?.ownerId === currentUser.id
  );

  const [membersState, setMembersState] = useState({
    key: "",
    members: [],
    error: "",
  });
  const [username, setUsername] = useState("");
  const [role, setRole] = useState("READ");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [suggestions, setSuggestions] = useState([]);

  useEffect(() => {
    const q = username.trim();
    if (q.length < 2 || q.includes("@")) return;
    let active = true;
    const timer = setTimeout(() => {
      api
        .get("/invites/suggestions", { params: { q } })
        .then((res) => active && setSuggestions(res.data.users))
        .catch(() => active && setSuggestions([]));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [username]);

  const fetchKey = `${owner}/${repo}`;
  const loading = membersState.key !== fetchKey;
  const members = loading ? [] : membersState.members;
  const loadError = loading ? "" : membersState.error;

  const loadMembers = useCallback(
    (activeRef = { current: true }) => {
      repoApi
        .collaborators(owner, repo)
        .then((res) => {
          if (!activeRef.current) return;
          setMembersState({
            key: fetchKey,
            members: res.data?.collaborators ?? [],
            error: "",
          });
        })
        .catch((err) => {
          if (!activeRef.current) return;
          setMembersState({
            key: fetchKey,
            members: [],
            error:
              err.response?.data?.error || "Failed to load collaborators.",
          });
        });
    },
    [fetchKey, owner, repo]
  );

  useEffect(() => {
    const activeRef = { current: true };
    loadMembers(activeRef);
    return () => {
      activeRef.current = false;
    };
  }, [loadMembers]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!username.trim()) return;
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      const res = await repoApi.addCollaborator(owner, repo, {
        username: username.trim().toLowerCase(),
        role,
      });
      setUsername("");
      setNotice(res.data?.message || "");
      loadMembers({ current: true });
    } catch (err) {
      setActionError(
        err.response?.data?.error || "Failed to add collaborator."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (memberUsername) => {
    setActionError("");
    try {
      await repoApi.removeCollaborator(owner, repo, memberUsername);
      loadMembers({ current: true });
    } catch (err) {
      setActionError(
        err.response?.data?.error || "Failed to remove collaborator."
      );
    }
  };

  return (
    <div className="space-y-5">
      {isOwner && (
        <form
          onSubmit={handleAdd}
          className="glass-panel flex flex-wrap items-end gap-3 rounded-2xl p-4"
        >
          <label className="min-w-[200px] flex-1 text-xs font-semibold text-slate-300">
            Invite by username or email
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="teammate or teammate@example.com"
              list="user-suggestions"
              autoComplete="off"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs font-normal text-slate-100 outline-none focus:border-violet-500"
            />
            <datalist id="user-suggestions">
              {suggestions.map((u) => (
                <option key={u.username} value={u.username}>
                  {u.displayName || u.username}
                </option>
              ))}
            </datalist>
          </label>

          <label className="text-xs font-semibold text-slate-300">
            Role
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="mt-1 block rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-normal text-slate-100 outline-none focus:border-violet-500"
            >
              <option value="READ" className="bg-slate-900">READ</option>
              <option value="WRITE" className="bg-slate-900">WRITE</option>
            </select>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-violet-600/25 transition hover:brightness-110 disabled:opacity-60"
          >
            <UserPlus className="h-3.5 w-3.5" />
            {saving ? "Sending..." : "Send invite"}
          </button>
        </form>
      )}

      {notice && <p role="status" className="px-1 text-xs text-emerald-300">{notice}</p>}

      {(loadError || actionError) && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError || loadError}</span>
        </div>
      )}

      <div className="glass-panel divide-y divide-slate-800/80 overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 text-xs">
          <div className="flex items-center gap-3">
            <Avatar name={owner} size="sm" />
            <div>
              <p className="font-mono font-semibold text-white">@{owner}</p>
              <p className="text-[11px] text-slate-400">Repository owner</p>
            </div>
          </div>
          <span className="rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-violet-300">
            OWNER
          </span>
        </div>

        {loading ? (
          <p className="px-5 py-6 text-center text-xs text-slate-400">
            Loading collaborators...
          </p>
        ) : members.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <Users className="mx-auto h-6 w-6 text-slate-500" />
            <p className="mt-2 text-xs text-slate-400">
              No additional collaborators yet.
            </p>
          </div>
        ) : (
          members.map((member) => {
            const mUser = member.user || member;
            return (
              <div
                key={member.id || mUser.username}
                className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs"
              >
                <div className="flex items-center gap-3">
                  <Avatar name={mUser.username} avatarUrl={mUser.avatarUrl} size="sm" />
                  <div>
                    <p className="font-mono font-semibold text-slate-100">
                      @{mUser.username}
                    </p>
                    {mUser.email && (
                      <p className="text-[11px] text-slate-400">{mUser.email}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[10px] font-semibold text-slate-300">
                    {member.role}
                  </span>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => handleRemove(mUser.username)}
                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                      title="Remove collaborator"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
