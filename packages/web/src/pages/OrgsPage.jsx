import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Building2,
  Users,
  Shield,
  FolderGit2,
  Plus,
  Trash2,
  AlertCircle,
  ArrowLeft,
  Globe,
  Lock,
  GitFork,
  Star,
} from "lucide-react";
import { orgApi } from "../lib/api";
import { Avatar, EmptyState } from "../components/ui/DesignSystem";

export default function OrgsPage({ user = null, onRepositoryCreated }) {
  const { slug } = useParams();
  const navigate = useNavigate();

  const [orgs, setOrgs] = useState([]);
  const [org, setOrg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("repos");

  // Forms
  const [newOrg, setNewOrg] = useState({ name: "", description: "" });
  const [newRepo, setNewRepo] = useState({ name: "", description: "", isPublic: true });
  const [memberForm, setMemberForm] = useState({ username: "", role: "MEMBER" });
  const [teamForm, setTeamForm] = useState({ name: "", description: "" });
  const [teamMemberInput, setTeamMemberInput] = useState({});
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await orgApi.list();
      setOrgs(data?.orgs ?? []);
    } catch (err) {
      setError(err.response?.data?.error || "Failed to load organizations.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOrg = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError("");
    try {
      const { data } = await orgApi.get(slug);
      setOrg(data?.org || null);
    } catch (err) {
      setError(err.response?.data?.error || "Organization not found.");
      setOrg(null);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    let active = true;
    if (slug) {
      orgApi
        .get(slug)
        .then(({ data }) => {
          if (!active) return;
          setOrg(data?.org || null);
          setError("");
        })
        .catch((err) => {
          if (!active) return;
          setError(err.response?.data?.error || "Organization not found.");
          setOrg(null);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      orgApi
        .list()
        .then(({ data }) => {
          if (!active) return;
          setOrgs(data?.orgs ?? []);
          setError("");
        })
        .catch((err) => {
          if (active) setError(err.response?.data?.error || "Failed to load organizations.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [slug]);

  const handleCreateOrg = async (e) => {
    e.preventDefault();
    if (!newOrg.name.trim()) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await orgApi.create(newOrg);
      setNewOrg({ name: "", description: "" });
      if (data?.org?.slug) navigate(`/orgs/${data.org.slug}`);
      else loadList();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to create organization.");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateOrgRepo = async (e) => {
    e.preventDefault();
    if (!newRepo.name.trim()) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await orgApi.createRepo(slug, newRepo);
      if (data?.repo) onRepositoryCreated?.(data.repo);
      setNewRepo({ name: "", description: "", isPublic: true });
      loadOrg();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to create org repository.");
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!memberForm.username.trim()) return;
    setError("");
    try {
      await orgApi.addMember(slug, memberForm);
      setMemberForm({ username: "", role: "MEMBER" });
      loadOrg();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to add member.");
    }
  };

  const handleRemoveMember = async (username) => {
    setError("");
    try {
      await orgApi.removeMember(slug, username);
      loadOrg();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to remove member.");
    }
  };

  const handleCreateTeam = async (e) => {
    e.preventDefault();
    if (!teamForm.name.trim()) return;
    setError("");
    try {
      await orgApi.createTeam(slug, teamForm);
      setTeamForm({ name: "", description: "" });
      loadOrg();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to create team.");
    }
  };

  const handleAddTeamMember = async (teamId) => {
    const username = (teamMemberInput[teamId] || "").trim();
    if (!username) return;
    setError("");
    try {
      await orgApi.addTeamMember(slug, teamId, username);
      setTeamMemberInput((prev) => ({ ...prev, [teamId]: "" }));
      loadOrg();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to add team member.");
    }
  };

  const handleDeleteTeam = async (teamId) => {
    setError("");
    try {
      await orgApi.deleteTeam(slug, teamId);
      loadOrg();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to delete team.");
    }
  };

  if (!slug) {
    return (
      <div className="space-y-6">
        <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-bold text-white">
              <Building2 className="h-5 w-5 text-violet-400" />
              Organizations &amp; Teams
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Group repositories, manage role-based members, and organize engineering teams.
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {user && (
          <form onSubmit={handleCreateOrg} className="glass-panel flex flex-wrap items-end gap-3 rounded-2xl p-4">
            <label className="min-w-[180px] flex-1 text-xs font-semibold text-slate-300">
              Organization name
              <input
                required
                value={newOrg.name}
                onChange={(e) => setNewOrg({ ...newOrg, name: e.target.value })}
                placeholder="Acme Engineering"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-normal text-white outline-none focus:border-violet-500"
              />
            </label>
            <label className="min-w-[220px] flex-1 text-xs font-semibold text-slate-300">
              Description
              <input
                value={newOrg.description}
                onChange={(e) => setNewOrg({ ...newOrg, description: e.target.value })}
                placeholder="Core backend and platform teams"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-normal text-white outline-none focus:border-violet-500"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Create org
            </button>
          </form>
        )}

        {loading ? (
          <div className="glass-panel rounded-2xl p-8 text-center text-xs text-slate-400">
            Loading organizations...
          </div>
        ) : orgs.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No organizations yet"
            description="Create your first organization above to collaborate across teams and shared repositories."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {orgs.map((item, i) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
              >
                <Link
                  to={`/orgs/${item.slug}`}
                  className="glass-panel block space-y-3 rounded-2xl p-5 transition hover:border-violet-500/50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-white">{item.name}</h2>
                      <p className="font-mono text-[11px] text-violet-400">@{item.slug}</p>
                    </div>
                    <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
                      {item.myRole}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    {item.description || "No description provided."}
                  </p>
                  <div className="flex items-center gap-4 border-t border-slate-800 pt-3 text-[11px] text-slate-400">
                    <span>{item._count?.repositories ?? 0} repos</span>
                    <span>{item._count?.members ?? 0} members</span>
                    <span>{item._count?.teams ?? 0} teams</span>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const isAdmin = ["OWNER", "ADMIN"].includes(org?.myRole);

  return (
    <div className="space-y-6">
      <Link
        to="/orgs"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-violet-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All organizations
      </Link>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {loading ? (
        <div className="glass-panel rounded-2xl p-8 text-center text-xs text-slate-400">
          Loading organization...
        </div>
      ) : !org ? (
        <EmptyState icon={Building2} title="Organization not found" />
      ) : (
        <>
          <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl p-6">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-sky-500 text-xl font-bold text-white shadow-lg shadow-violet-600/25">
                {org.name.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <h1 className="text-xl font-bold text-white">{org.name}</h1>
                <p className="font-mono text-xs text-violet-400">@{org.slug}</p>
                {org.description && <p className="mt-1 text-xs text-slate-400">{org.description}</p>}
              </div>
            </div>
            <div className="flex gap-4 text-xs text-slate-400">
              <span><strong className="text-white">{org._count?.repositories ?? 0}</strong> repos</span>
              <span><strong className="text-white">{org._count?.members ?? 0}</strong> members</span>
              <span><strong className="text-white">{org._count?.teams ?? 0}</strong> teams</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-1 border-b border-slate-800 pb-px">
            {[
              { id: "repos", label: "Repositories", icon: FolderGit2 },
              { id: "members", label: "Members", icon: Users },
              { id: "teams", label: "Teams", icon: Shield },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`relative inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium transition ${
                  tab === id ? "text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
                {tab === id && (
                  <motion.span
                    layoutId="org-tab-underline"
                    className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-violet-500 to-sky-400"
                  />
                )}
              </button>
            ))}
          </div>

          {tab === "repos" && (
            <div className="space-y-4">
              {org.myRole && (
                <form onSubmit={handleCreateOrgRepo} className="glass-panel flex flex-wrap items-end gap-3 rounded-2xl p-4">
                  <label className="min-w-[160px] flex-1 text-xs font-semibold text-slate-300">
                    New org repository
                    <input
                      required
                      value={newRepo.name}
                      onChange={(e) => setNewRepo({ ...newRepo, name: e.target.value })}
                      placeholder="platform-api"
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs font-normal text-white outline-none focus:border-violet-500"
                    />
                  </label>
                  <label className="min-w-[200px] flex-1 text-xs font-semibold text-slate-300">
                    Description
                    <input
                      value={newRepo.description}
                      onChange={(e) => setNewRepo({ ...newRepo, description: e.target.value })}
                      placeholder="Shared microservice"
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-normal text-white outline-none focus:border-violet-500"
                    />
                  </label>
                  <label className="flex items-center gap-2 pb-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={newRepo.isPublic}
                      onChange={(e) => setNewRepo({ ...newRepo, isPublic: e.target.checked })}
                    />
                    Public
                  </label>
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create repo
                  </button>
                </form>
              )}

              {org.repositories.length === 0 ? (
                <EmptyState icon={FolderGit2} title="No repositories in this organization yet" />
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {org.repositories.map((repo) => (
                    <Link
                      key={repo.id}
                      to={`/${org.slug}/${repo.slug}`}
                      className="glass-panel flex flex-col justify-between gap-3 rounded-2xl p-4 transition hover:border-violet-500/50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-100">
                          {org.slug}/{repo.slug}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300">
                          {repo.isPublic ? <Globe className="h-2.5 w-2.5" /> : <Lock className="h-2.5 w-2.5" />}
                          {repo.isPublic ? "Public" : "Private"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">{repo.description || "No description."}</p>
                      <div className="flex items-center gap-4 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1"><Star className="h-3 w-3" /> {repo._count?.stars ?? 0}</span>
                        <span className="inline-flex items-center gap-1"><GitFork className="h-3 w-3" /> {repo._count?.forks ?? 0}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "members" && (
            <div className="space-y-4">
              {isAdmin && (
                <form onSubmit={handleAddMember} className="glass-panel flex flex-wrap items-end gap-3 rounded-2xl p-4">
                  <label className="min-w-[180px] flex-1 text-xs font-semibold text-slate-300">
                    Add member by username
                    <input
                      required
                      value={memberForm.username}
                      onChange={(e) => setMemberForm({ ...memberForm, username: e.target.value })}
                      placeholder="username"
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs font-normal text-white outline-none focus:border-violet-500"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-300">
                    Role
                    <select
                      value={memberForm.role}
                      onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}
                      className="mt-1 block rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-normal text-white"
                    >
                      <option value="MEMBER">MEMBER</option>
                      <option value="ADMIN">ADMIN</option>
                      <option value="OWNER">OWNER</option>
                    </select>
                  </label>
                  <button
                    type="submit"
                    className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add member
                  </button>
                </form>
              )}

              <div className="glass-panel divide-y divide-slate-800/80 overflow-hidden rounded-2xl">
                {org.members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs">
                    <Link to={`/${m.user.username}`} className="flex items-center gap-3 hover:text-violet-300">
                      <Avatar name={m.user.displayName || m.user.username} avatarUrl={m.user.avatarUrl || ""} size="sm" />
                      <div>
                        <p className="font-semibold text-slate-100">{m.user.displayName || m.user.username}</p>
                        <p className="font-mono text-[11px] text-slate-400">@{m.user.username}</p>
                      </div>
                    </Link>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-violet-300">
                        {m.role}
                      </span>
                      {isAdmin && m.user.id !== user?.id && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(m.user.username)}
                          className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "teams" && (
            <div className="space-y-4">
              {isAdmin && (
                <form onSubmit={handleCreateTeam} className="glass-panel flex flex-wrap items-end gap-3 rounded-2xl p-4">
                  <label className="min-w-[160px] flex-1 text-xs font-semibold text-slate-300">
                    Team name
                    <input
                      required
                      value={teamForm.name}
                      onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
                      placeholder="Backend Core"
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-normal text-white outline-none focus:border-violet-500"
                    />
                  </label>
                  <label className="min-w-[200px] flex-1 text-xs font-semibold text-slate-300">
                    Description
                    <input
                      value={teamForm.description}
                      onChange={(e) => setTeamForm({ ...teamForm, description: e.target.value })}
                      placeholder="Maintainers of API and Git services"
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-normal text-white outline-none focus:border-violet-500"
                    />
                  </label>
                  <button
                    type="submit"
                    className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create team
                  </button>
                </form>
              )}

              {org.teams.length === 0 ? (
                <EmptyState icon={Shield} title="No teams yet" description="Create teams like @org/backend to organize contributors." />
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {org.teams.map((team) => (
                    <div key={team.id} className="glass-panel space-y-3 rounded-2xl p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-white">{team.name}</h3>
                          <p className="font-mono text-[11px] text-sky-400">@{org.slug}/{team.slug}</p>
                        </div>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTeam(team.id)}
                            className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      {team.description && <p className="text-xs text-slate-400">{team.description}</p>}
                      <div className="flex flex-wrap gap-1.5">
                        {team.members.length === 0 ? (
                          <span className="text-[11px] text-slate-500">No members yet</span>
                        ) : (
                          team.members.map((tm) => (
                            <span key={tm.id} className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 font-mono text-[10px] text-slate-200">
                              @{tm.user.username}
                            </span>
                          ))
                        )}
                      </div>
                      {isAdmin && (
                        <div className="flex gap-2 pt-2">
                          <input
                            value={teamMemberInput[team.id] || ""}
                            onChange={(e) =>
                              setTeamMemberInput((prev) => ({ ...prev, [team.id]: e.target.value }))
                            }
                            placeholder="Add username..."
                            className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-white outline-none focus:border-violet-500"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddTeamMember(team.id)}
                            className="rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
                          >
                            Add
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
