import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  MapPin,
  Link as LinkIcon,
  CalendarDays,
  FolderGit2,
  Globe,
  Lock,
  Search,
  Copy,
  Check,
  Settings,
  Sparkles,
  BookOpen,
  Box,
  Layers,
  Activity,
} from "lucide-react";
import ContributionGraph from "../components/profile/ContributionGraph";
import Avatar3DPicker from "../components/profile/Avatar3DPicker";
import { authApi, userApi, workspaceApi } from "../lib/api";

function AnimatedAvatar({ avatarUrl, name, username, onCustomize, canEdit }) {
  const initials = (name || username || "VH")
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <div className="relative mx-auto h-36 w-36 max-w-full sm:mx-0">
      <motion.div
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 18, ease: "linear" }}
        className="absolute -inset-1 rounded-[2rem] bg-gradient-to-tr from-violet-500 via-fuchsia-400 to-sky-400 opacity-80 blur-[2px]"
      />
      <motion.div
        animate={{ scale: [1, 1.02, 1] }}
        transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
        className="relative h-full w-full overflow-hidden rounded-[1.85rem] border-4 border-[#0d1322] bg-slate-900 shadow-2xl"
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={username || name}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-violet-600 via-indigo-500 to-sky-500 text-4xl font-bold text-white">
            {initials}
          </div>
        )}
      </motion.div>

      {canEdit ? (
        <button
          type="button"
          onClick={onCustomize}
          className="absolute -bottom-2 -right-2 inline-flex items-center gap-1 rounded-full border-2 border-[#0d1322] bg-gradient-to-r from-violet-600 to-sky-500 px-2.5 py-1 text-[10px] font-semibold text-white shadow-lg transition hover:brightness-110"
        >
          <Box className="h-3 w-3" />
          3D Avatar
        </button>
      ) : (
        <span
          title="Active VersionHub developer"
          className="absolute -bottom-1.5 -right-1.5 inline-flex items-center gap-1 rounded-full border-2 border-[#0d1322] bg-emerald-600 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-md"
        >
          <Sparkles className="h-3 w-3" />
          Active
        </span>
      )}
    </div>
  );
}

export default function ProfilePage({
  user = null,
  repositories: initialRepos = [],
  onUserUpdate,
}) {
  const { username: paramUsername } = useParams();
  const targetUsername = paramUsername || user?.username || "";
  const isOwnProfile = Boolean(
    user?.username &&
      targetUsername &&
      user.username.toLowerCase() === targetUsername.toLowerCase()
  );

  const [profileState, setProfileState] = useState({
    username: "",
    profile: null,
    repositories: [],
    contributions: [],
    totalCommits: 0,
    error: "",
  });

  const [activeTab, setActiveTab] = useState("overview");
  const [search, setSearch] = useState("");
  const [visibility, setVisibility] = useState("all");
  const [copiedHandle, setCopiedHandle] = useState(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [avatarNotice, setAvatarNotice] = useState("");
  const [activity, setActivity] = useState([]);
  const [newTechTag, setNewTechTag] = useState("");
  const [savingTech, setSavingTech] = useState(false);

  useEffect(() => {
    if (!isOwnProfile) return;
    let active = true;
    workspaceApi
      .activity()
      .then((res) => {
        if (active) setActivity(res.data?.activity ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOwnProfile]);

  const loading = Boolean(targetUsername) && profileState.username !== targetUsername;

  useEffect(() => {
    if (!targetUsername) return;
    let active = true;

    Promise.allSettled([
      userApi.repos(targetUsername),
      userApi.contributions(targetUsername),
    ]).then(([reposRes, contribRes]) => {
      if (!active) return;

      const userRepos =
        reposRes.status === "fulfilled"
          ? reposRes.value.data?.repos ?? []
          : isOwnProfile
          ? initialRepos
          : [];

      let profile = null;
      let contributions = [];
      let totalCommits = 0;
      if (contribRes.status === "fulfilled") {
        const data = contribRes.value.data;
        profile = data?.user || null;
        contributions = data?.contributions ?? data?.days ?? [];
        if (typeof data?.total === "number") {
          totalCommits = data.total;
        } else if (Array.isArray(contributions)) {
          totalCommits = contributions.reduce(
            (sum, item) => sum + (Number(item?.count) || 0),
            0
          );
        } else if (contributions && typeof contributions === "object") {
          totalCommits = Object.values(contributions).reduce(
            (sum, value) => sum + (Number(value) || 0),
            0
          );
        }
      }

      setProfileState({
        username: targetUsername,
        profile,
        repositories: userRepos,
        contributions,
        totalCommits,
        error:
          contribRes.status === "rejected" &&
          contribRes.reason?.response?.status === 404
            ? `User @${targetUsername} was not found.`
            : "",
      });
    });

    return () => {
      active = false;
    };
  }, [initialRepos, isOwnProfile, targetUsername]);

  const repositories = useMemo(
    () => (loading ? [] : profileState.repositories),
    [loading, profileState.repositories]
  );
  const displayUser = isOwnProfile
    ? user
    : profileState.profile ||
      repositories[0]?.owner || { username: targetUsername };
  const displayName = displayUser?.displayName || targetUsername || "Developer";
  const bio =
    displayUser?.bio ||
    "Self-hosted Git workflows, verified SHA-256 commit history, and developer tooling.";

  const filteredRepos = useMemo(() => {
    return repositories.filter((repo) => {
      const matchesVisibility =
        visibility === "all"
          ? true
          : visibility === "public"
          ? Boolean(repo.isPublic)
          : !repo.isPublic;
      const q = search.trim().toLowerCase();
      const matchesQuery =
        !q ||
        (repo.name || "").toLowerCase().includes(q) ||
        (repo.slug || "").toLowerCase().includes(q) ||
        (repo.description || "").toLowerCase().includes(q);
      return matchesVisibility && matchesQuery;
    });
  }, [repositories, search, visibility]);

  const handleCopyRemotePrefix = () => {
    navigator.clipboard?.writeText(`${window.location.origin}/${targetUsername}/`);
    setCopiedHandle(true);
    setTimeout(() => setCopiedHandle(false), 1600);
  };

  const handleSave3DAvatar = async (avatarDataUri) => {
    setSavingAvatar(true);
    setAvatarNotice("");
    try {
      const { data } = await authApi.updateProfile({ avatarUrl: avatarDataUri });
      if (data?.user) {
        onUserUpdate?.(data.user);
      }
      setPickerOpen(false);
      setAvatarNotice("3D Avatar updated!");
      setTimeout(() => setAvatarNotice(""), 2500);
    } catch {
      // Fallback: update local user state if avatar URI exceeds backend URL validation
      onUserUpdate?.({ ...user, avatarUrl: avatarDataUri });
      setPickerOpen(false);
      setAvatarNotice("3D Avatar applied locally.");
      setTimeout(() => setAvatarNotice(""), 2500);
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleUpdateTechStack = async (nextStack) => {
    setSavingTech(true);
    try {
      const { data } = await authApi.updateProfile({ techStack: nextStack });
      if (data?.user) onUserUpdate?.(data.user);
    } catch {
      // keep silent; UI shows current persisted state
    } finally {
      setSavingTech(false);
    }
  };

  const handleAddTechTag = async (e) => {
    e.preventDefault();
    const tag = newTechTag.trim();
    if (!tag) return;
    const current = Array.isArray(user?.techStack) ? user.techStack : [];
    if (current.some((t) => t.toLowerCase() === tag.toLowerCase())) {
      setNewTechTag("");
      return;
    }
    setNewTechTag("");
    await handleUpdateTechStack([...current, tag].slice(0, 20));
  };

  const handleRemoveTechTag = async (tag) => {
    const current = Array.isArray(user?.techStack) ? user.techStack : [];
    await handleUpdateTechStack(current.filter((t) => t !== tag));
  };

  return (
    <div className="space-y-6">
      {profileState.error && profileState.username === targetUsername && (
        <p
          role="alert"
          className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300"
        >
          {profileState.error}
        </p>
      )}

      {/* Cover Banner + Profile Header */}
      <div className="glass-panel overflow-hidden rounded-3xl">
        <div className="relative h-36 w-full overflow-hidden bg-gradient-to-r from-violet-900/70 via-indigo-900/60 to-sky-900/60 sm:h-44">
          <div className="bg-dev-grid absolute inset-0 opacity-60" />
          <svg
            viewBox="0 0 1200 180"
            preserveAspectRatio="none"
            className="absolute inset-x-0 bottom-0 h-24 w-full opacity-50"
          >
            <path
              d="M0 150 L180 75 L340 125 L520 55 L740 130 L940 60 L1200 140 L1200 180 L0 180 Z"
              fill="rgba(124, 58, 237, 0.35)"
            />
            <path
              d="M0 165 L240 100 L440 140 L680 85 L920 145 L1200 95 L1200 180 L0 180 Z"
              fill="rgba(56, 189, 248, 0.22)"
            />
          </svg>

          {avatarNotice && (
            <div className="absolute right-4 top-4 rounded-full border border-emerald-500/40 bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-200 backdrop-blur">
              {avatarNotice}
            </div>
          )}
        </div>

        <div className="px-6 pb-6">
          <div className="-mt-16 flex flex-col gap-5 sm:-mt-14 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-end sm:text-left">
              <AnimatedAvatar
                avatarUrl={displayUser?.avatarUrl}
                name={displayName}
                username={targetUsername}
                canEdit={isOwnProfile}
                onCustomize={() => setPickerOpen(true)}
              />

              <div className="pb-1">
                <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                  <h1 className="text-2xl font-bold tracking-tight text-white">
                    {displayName}
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                    Developer
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                  <span className="font-mono text-sm text-violet-400">
                    @{targetUsername}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyRemotePrefix}
                    title="Copy remote prefix"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300 transition hover:border-violet-500/50 hover:text-white"
                  >
                    {copiedHandle ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Remote
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {isOwnProfile && (
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-violet-600/25 transition hover:brightness-110"
                >
                  <Box className="h-3.5 w-3.5" />
                  Customize 3D Avatar
                </button>
                <Link
                  to="/settings"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-violet-500/50 hover:text-white"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Edit profile
                </Link>
              </div>
            )}
          </div>

          <p className="mt-4 max-w-2xl text-xs leading-relaxed text-slate-300">
            {bio}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-5 text-xs text-slate-400">
            <span>
              <strong className="font-mono text-white">{repositories.length}</strong>{" "}
              Repositories
            </span>
            <span>
              <strong className="font-mono text-emerald-400">
                {loading ? 0 : profileState.totalCommits}
              </strong>{" "}
              Commits (1y)
            </span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-800/80">
        {[
          { id: "overview", label: "Overview", icon: BookOpen },
          {
            id: "repositories",
            label: "Repositories",
            icon: FolderGit2,
            count: repositories.length,
          },
          { id: "projects", label: "Projects", icon: Layers },
          { id: "activity", label: "Activity", icon: Activity },
        ].map(({ id, label, icon: Icon, count }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`relative inline-flex items-center gap-2 px-4 py-3 text-xs font-medium transition sm:text-sm ${
                active
                  ? "font-semibold text-violet-300"
                  : "text-slate-400 hover:text-slate-100"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
              {typeof count === "number" && (
                <span className="rounded-full bg-violet-500/20 px-2 py-0.5 text-[11px] font-semibold text-violet-300">
                  {count}
                </span>
              )}
              {active && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-gradient-to-r from-violet-500 to-sky-400" />
              )}
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* Left Main Content */}
        <section className="min-w-0 space-y-6">
          {activeTab === "overview" && (
            <ContributionGraph
              contributions={loading ? [] : profileState.contributions}
            />
          )}

          {activeTab === "activity" && (
            <div className="glass-panel space-y-3 rounded-2xl p-5">
              <h2 className="text-sm font-bold text-white">Recent Activity</h2>
              {activity.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  No recent activity recorded yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {activity.map((item) => (
                    <Link
                      key={item.id}
                      to={item.link || "/dashboard"}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-xs transition hover:border-violet-500/40"
                    >
                      <div>
                        <p className="font-medium text-slate-200">{item.action}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-sky-400">
                          {item.target} · {item.branch}
                        </p>
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {item.createdAt
                          ? new Date(item.createdAt).toLocaleDateString()
                          : ""}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "projects" && (
            <div className="glass-panel rounded-2xl p-6 text-center">
              <Layers className="mx-auto h-7 w-7 text-violet-400" />
              <h3 className="mt-2 text-sm font-semibold text-white">
                Pinned Project Boards
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Pin repositories from your workspace to highlight key engineering milestones here.
              </p>
            </div>
          )}

          {(activeTab === "overview" || activeTab === "repositories") && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-white">
                  {activeTab === "overview"
                    ? "Recent repositories"
                    : "All repositories"}
                </h2>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Find a repository..."
                      className="rounded-xl border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-violet-500"
                    />
                  </div>
                  <select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 outline-none focus:border-violet-500"
                  >
                    <option value="all">All</option>
                    <option value="public">Public</option>
                    <option value="private">Private</option>
                  </select>
                </div>
              </div>

              {loading ? (
                <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-400">
                  Loading repositories...
                </div>
              ) : filteredRepos.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
                  No matching repositories found.
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {(activeTab === "overview"
                    ? filteredRepos.slice(0, 6)
                    : filteredRepos
                  ).map((repo) => {
                    const repoOwner = repo.owner?.username || targetUsername;
                    return (
                      <Link
                        key={repo.id}
                        to={`/${repoOwner}/${repo.slug}`}
                        className="glass-panel group flex flex-col justify-between rounded-2xl p-4 transition hover:border-violet-500/50"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-violet-300 group-hover:underline">
                              <FolderGit2 className="h-4 w-4" />
                              {repo.name || repo.slug}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                repo.isPublic
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                  : "border-slate-700 bg-slate-800/80 text-slate-300"
                              }`}
                            >
                              {repo.isPublic ? (
                                <Globe className="h-2.5 w-2.5" />
                              ) : (
                                <Lock className="h-2.5 w-2.5" />
                              )}
                              {repo.isPublic ? "Public" : "Private"}
                            </span>
                          </div>
                          <p className="mt-2 line-clamp-2 text-xs text-slate-400">
                            {repo.description || "No description provided."}
                          </p>
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1.5 text-slate-400">
                            <span className="h-2.5 w-2.5 rounded-full bg-violet-500" />
                            {repo.defaultBranch || "main"}
                          </span>
                          <span>
                            {repo.createdAt
                              ? new Date(repo.createdAt).toLocaleDateString()
                              : ""}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right Sidebar: About Me & Tech Stack */}
        <aside className="h-fit space-y-5">
          <div className="glass-panel space-y-4 rounded-2xl p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              About Me
            </h3>

            <div className="space-y-2.5 text-xs text-slate-300">
              {displayUser?.location && (
                <div className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 text-slate-500" />
                  <span>{displayUser.location}</span>
                </div>
              )}
              {displayUser?.website && (
                <div className="flex items-center gap-2">
                  <LinkIcon className="h-3.5 w-3.5 text-slate-500" />
                  <a
                    href={
                      /^https?:\/\//.test(displayUser.website)
                        ? displayUser.website
                        : `https://${displayUser.website}`
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="truncate text-sky-400 hover:underline"
                  >
                    {displayUser.website}
                  </a>
                </div>
              )}
              {displayUser?.createdAt && (
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-3.5 w-3.5 text-slate-500" />
                  <span>
                    Joined {new Date(displayUser.createdAt).toLocaleDateString()}
                  </span>
                </div>
              )}
            </div>

            <div className="border-t border-slate-800/80 pt-4">
              <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Tech Stack
              </p>
              {(displayUser?.techStack?.length ?? 0) === 0 ? (
                <p className="text-xs text-slate-500">
                  {isOwnProfile
                    ? "No technologies added yet."
                    : "No technologies listed."}
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {displayUser.techStack.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 font-mono text-[10px] text-slate-300"
                    >
                      {tag}
                      {isOwnProfile && (
                        <button
                          type="button"
                          disabled={savingTech}
                          onClick={() => handleRemoveTechTag(tag)}
                          className="text-slate-500 hover:text-rose-400"
                          title={`Remove ${tag}`}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
              {isOwnProfile && (
                <form onSubmit={handleAddTechTag} className="mt-3 flex gap-1.5">
                  <input
                    value={newTechTag}
                    onChange={(e) => setNewTechTag(e.target.value)}
                    placeholder="Add skill (e.g. Rust)"
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 placeholder-slate-500 outline-none focus:border-violet-500"
                  />
                  <button
                    type="submit"
                    disabled={savingTech || !newTechTag.trim()}
                    className="rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50"
                  >
                    Add
                  </button>
                </form>
              )}
            </div>
          </div>
        </aside>
      </div>

      <Avatar3DPicker
        isOpen={pickerOpen}
        currentAvatarUrl={displayUser?.avatarUrl || ""}
        username={targetUsername}
        onClose={() => setPickerOpen(false)}
        onSave={handleSave3DAvatar}
        saving={savingAvatar}
      />
    </div>
  );
}
