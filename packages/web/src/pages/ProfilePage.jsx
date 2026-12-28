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
} from "lucide-react";
import ContributionGraph from "../components/profile/ContributionGraph";
import { userApi } from "../lib/api";

function AnimatedAvatar({ avatarUrl, name, username }) {
  const initials = (name || username || "VH")
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <div className="relative mx-auto h-44 w-44 max-w-full">
      <motion.div
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 16, ease: "linear" }}
        className="absolute -inset-1 rounded-[2rem] bg-gradient-to-tr from-violet-500 via-fuchsia-400 to-emerald-400 opacity-75 blur-[2px]"
      />
      <motion.div
        animate={{ scale: [1, 1.02, 1] }}
        transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
        className="relative h-full w-full overflow-hidden rounded-[1.85rem] border-4 border-white bg-slate-100 shadow-xl"
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={username || name}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-violet-600 via-indigo-500 to-emerald-500 text-5xl font-bold text-white">
            {initials}
          </div>
        )}
      </motion.div>
      <span
        title="Active VersionHub user"
        className="absolute -bottom-1.5 -right-1.5 inline-flex items-center gap-1 rounded-full border-2 border-white bg-emerald-600 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-md"
      >
        <Sparkles className="h-3 w-3" />
        Active
      </span>
    </div>
  );
}

export default function ProfilePage({ user = null, repositories: initialRepos = [] }) {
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
    "Self-hosted Git workflows, verified commit history, and developer tools.";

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

  return (
    <div className="space-y-6">
      {profileState.error && profileState.username === targetUsername && (
        <p
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
        >
          {profileState.error}
        </p>
      )}

      <div className="grid gap-8 lg:grid-cols-[290px_minmax(0,1fr)]">
        <aside className="h-fit space-y-5 rounded-3xl border border-white/80 bg-white/75 p-6 shadow-xl shadow-slate-900/[0.04] backdrop-blur-xl">
          <AnimatedAvatar
            avatarUrl={displayUser?.avatarUrl}
            name={displayName}
            username={targetUsername}
          />

          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              {displayName}
            </h1>
            <div className="mt-0.5 flex items-center gap-2">
              <span className="font-mono text-sm text-violet-600">
                @{targetUsername}
              </span>
              <button
                type="button"
                onClick={handleCopyRemotePrefix}
                title="Copy remote prefix"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 transition hover:border-violet-300 hover:text-violet-700"
              >
                {copiedHandle ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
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

          <p className="text-xs leading-relaxed text-slate-600">{bio}</p>

          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3 text-center">
            <div>
              <p className="text-base font-bold text-slate-900">
                {repositories.length}
              </p>
              <p className="text-[10px] uppercase tracking-wider text-slate-500">
                Repos
              </p>
            </div>
            <div>
              <p className="text-base font-bold text-emerald-700">
                {loading ? 0 : profileState.totalCommits}
              </p>
              <p className="text-[10px] uppercase tracking-wider text-slate-500">
                Commits (1y)
              </p>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-200/70 pt-4 text-xs text-slate-600">
            {displayUser?.location && (
              <div className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-slate-400" />
                <span>{displayUser.location}</span>
              </div>
            )}
            {displayUser?.website && (
              <div className="flex items-center gap-2">
                <LinkIcon className="h-3.5 w-3.5 text-slate-400" />
                <a
                  href={
                    /^https?:\/\//.test(displayUser.website)
                      ? displayUser.website
                      : `https://${displayUser.website}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="truncate text-violet-600 hover:underline"
                >
                  {displayUser.website}
                </a>
              </div>
            )}
            {displayUser?.createdAt && (
              <div className="flex items-center gap-2">
                <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                <span>
                  Joined {new Date(displayUser.createdAt).toLocaleDateString()}
                </span>
              </div>
            )}
          </div>

          {isOwnProfile && (
            <Link
              to="/settings"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-violet-400 hover:text-violet-700"
            >
              <Settings className="h-3.5 w-3.5" />
              Edit profile & tokens
            </Link>
          )}
        </aside>

        <section className="min-w-0 space-y-6">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80">
            {[
              { id: "overview", label: "Overview", icon: BookOpen },
              {
                id: "repositories",
                label: "Repositories",
                icon: FolderGit2,
                count: repositories.length,
              },
            ].map(({ id, label, icon: Icon, count }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`relative inline-flex items-center gap-2 px-4 py-3 text-sm font-medium transition ${
                    active
                      ? "font-semibold text-violet-700"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                  {typeof count === "number" && (
                    <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
                      {count}
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-violet-600" />
                  )}
                </button>
              );
            })}
          </div>

          {activeTab === "overview" && (
            <ContributionGraph
              contributions={loading ? [] : profileState.contributions}
            />
          )}

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                {activeTab === "overview"
                  ? "Recent repositories"
                  : "All repositories"}
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Find a repository..."
                    className="rounded-xl border border-slate-200 bg-white/90 py-1.5 pl-8 pr-3 text-xs text-slate-800 outline-none focus:border-violet-500"
                  />
                </div>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white/90 px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-violet-500"
                >
                  <option value="all">All</option>
                  <option value="public">Public</option>
                  <option value="private">Private</option>
                </select>
              </div>
            </div>

            {loading ? (
              <div className="rounded-2xl border border-white/80 bg-white/70 p-8 text-center text-sm text-slate-500">
                Loading repositories...
              </div>
            ) : filteredRepos.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center text-xs text-slate-500">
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
                      className="group flex flex-col justify-between rounded-2xl border border-white/80 bg-white/80 p-4 shadow-sm transition hover:border-violet-400 hover:bg-white"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-violet-700 group-hover:underline">
                            <FolderGit2 className="h-4 w-4" />
                            {repo.name || repo.slug}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              repo.isPublic
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-slate-100 text-slate-600"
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
                        <p className="mt-2 line-clamp-2 text-xs text-slate-600">
                          {repo.description || "No description provided."}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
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
        </section>
      </div>
    </div>
  );
}
