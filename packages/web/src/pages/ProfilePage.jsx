import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  MapPin,
  Link as LinkIcon,
  CalendarDays,
  FolderGit2,
  GitCommit,
  Globe,
  Lock,
  Search,
  Copy,
  Check,
  Settings,
  Flame,
  Sparkles,
  BookOpen,
  Activity,
} from "lucide-react";
import { commitApi, repoApi } from "../lib/api";

const WEEK_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const INTENSITY_CLASSES = [
  "bg-slate-100 border-slate-200/80",
  "bg-emerald-200/90 border-emerald-300/80",
  "bg-emerald-400/90 border-emerald-500/70",
  "bg-emerald-500 border-emerald-600",
  "bg-emerald-700 border-emerald-800",
];

function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getLevel(count, maxCount) {
  if (!count || count <= 0) return 0;
  if (maxCount <= 1) return 4;
  const ratio = count / maxCount;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

function buildContributionWeeks(rawContributions) {
  const map = new Map();
  if (Array.isArray(rawContributions)) {
    for (const entry of rawContributions) {
      if (!entry) continue;
      const key = String(entry.date || entry.day || "").slice(0, 10);
      const count = Number(entry.count ?? entry.commits ?? 0) || 0;
      if (key) map.set(key, (map.get(key) || 0) + count);
    }
  } else if (rawContributions && typeof rawContributions === "object") {
    for (const [key, value] of Object.entries(rawContributions)) {
      map.set(key.slice(0, 10), Number(value) || 0);
    }
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Align end to Saturday so every column is a clean 7-day week
  const endDate = new Date(today);
  endDate.setDate(today.getDate() + (6 - today.getDay()));

  const totalDays = 53 * 7;
  const startDate = new Date(endDate);
  startDate.setDate(endDate.getDate() - (totalDays - 1));

  const weeks = [];
  let maxCount = 0;
  let totalCommits = 0;
  let activeDays = 0;

  for (let w = 0; w < 53; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const cellDate = new Date(startDate);
      cellDate.setDate(startDate.getDate() + w * 7 + d);
      const key = formatDateKey(cellDate);
      const isFuture = cellDate > today;
      const count = isFuture ? 0 : map.get(key) || 0;

      if (!isFuture) {
        totalCommits += count;
        if (count > 0) activeDays += 1;
        if (count > maxCount) maxCount = count;
      }

      days.push({
        key,
        date: cellDate,
        count,
        isFuture,
      });
    }
    weeks.push(days);
  }

  // Current & longest streak ending on or before today
  let longestStreak = 0;
  let running = 0;
  const flat = weeks.flat().filter((c) => !c.isFuture);
  for (const cell of flat) {
    if (cell.count > 0) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 0;
    }
  }

  let currentStreak = 0;
  for (let i = flat.length - 1; i >= 0; i--) {
    if (flat[i].count > 0) currentStreak += 1;
    else if (i === flat.length - 1) continue;
    else break;
  }

  return { weeks, maxCount, totalCommits, activeDays, currentStreak, longestStreak };
}

function AnimatedAvatar({ avatarUrl, name, username }) {
  const initials = (name || username || "VH")
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <div className="relative mx-auto h-44 w-44 max-w-full">
      {/* Rotating ambient halo */}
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
        title="Verified VersionHub maintainer"
        className="absolute -bottom-1.5 -right-1.5 inline-flex items-center gap-1 rounded-full border-2 border-white bg-emerald-600 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-md"
      >
        <Sparkles className="h-3 w-3" />
        Active
      </span>
    </div>
  );
}

export default function ProfilePage({ currentUser = null }) {
  const { owner } = useParams();
  const targetUsername = owner || currentUser?.username || "";
  const isOwnProfile = Boolean(
    currentUser?.username &&
      targetUsername &&
      currentUser.username.toLowerCase() === targetUsername.toLowerCase()
  );

  const [profileUser, setProfileUser] = useState(isOwnProfile ? currentUser : null);
  const [repositories, setRepositories] = useState([]);
  const [rawContributions, setRawContributions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [activeTab, setActiveTab] = useState("overview"); // overview | repositories | activity
  const [search, setSearch] = useState("");
  const [visibility, setVisibility] = useState("all"); // all | public | private
  const [hoveredCell, setHoveredCell] = useState(null);
  const [copiedHandle, setCopiedHandle] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    if (isOwnProfile && currentUser) {
      setProfileUser(currentUser);
    }

    const loadProfileData = async () => {
      try {
        const [reposRes, contribRes] = await Promise.allSettled([
          repoApi.list(),
          targetUsername
            ? commitApi.contributions(targetUsername)
            : Promise.resolve({ data: { contributions: [] } }),
        ]);

        if (!active) return;

        if (reposRes.status === "fulfilled") {
          const allRepos =
            reposRes.value.data?.repos ?? reposRes.value.data?.repositories ?? [];
          const filtered = targetUsername
            ? allRepos.filter(
                (r) =>
                  (r.owner?.username || currentUser?.username || "").toLowerCase() ===
                  targetUsername.toLowerCase()
              )
            : allRepos;
          setRepositories(filtered);

          if (!profileUser && filtered[0]?.owner) {
            setProfileUser(filtered[0].owner);
          }
        }

        if (contribRes.status === "fulfilled") {
          const data = contribRes.value.data;
          setRawContributions(
            data?.contributions ?? data?.days ?? data?.heatmap ?? data ?? []
          );
        }
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.error || "Failed to load profile.");
      } finally {
        if (active) setLoading(false);
      }
    };

    loadProfileData();
    return () => {
      active = false;
    };
  }, [currentUser, isOwnProfile, targetUsername]);

  const displayUser = profileUser || (isOwnProfile ? currentUser : null);
  const displayName = displayUser?.displayName || targetUsername || "Developer";
  const bio =
    displayUser?.bio ||
    "Building self-hosted Git workflows, verified commit DAGs, and full-stack developer tools.";

  const graph = useMemo(
    () => buildContributionWeeks(rawContributions),
    [rawContributions]
  );

  const monthLabels = useMemo(() => {
    const labels = [];
    let lastMonth = -1;
    graph.weeks.forEach((week, idx) => {
      const first = week[0]?.date;
      if (!first) return;
      const month = first.getMonth();
      if (month !== lastMonth) {
        labels.push({
          index: idx,
          label: first.toLocaleDateString(undefined, { month: "short" }),
        });
        lastMonth = month;
      }
    });
    return labels;
  }, [graph.weeks]);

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
    const origin = window.location.origin;
    navigator.clipboard?.writeText(`${origin}/${targetUsername}/`);
    setCopiedHandle(true);
    setTimeout(() => setCopiedHandle(false), 1600);
  };

  return (
    <div className="space-y-6">
      {error && (
        <p
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
        >
          {error}
        </p>
      )}

      <div className="grid gap-8 lg:grid-cols-[290px_minmax(0,1fr)]">
        {/* Left Sidebar: Animated Avatar + GitHub-style Bio */}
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
                title="Copy Git remote prefix"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:border-violet-300 hover:text-violet-700 transition"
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
                {graph.totalCommits}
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
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-700 shadow-sm hover:border-violet-400 hover:text-violet-700 transition"
            >
              <Settings className="h-3.5 w-3.5" />
              Edit profile & tokens
            </Link>
          )}
        </aside>

        {/* Right Column: Tabs + Contribution Graph + Repositories */}
        <section className="min-w-0 space-y-6">
          {/* GitHub-style underline navigation */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80">
            {[
              { id: "overview", label: "Overview", icon: BookOpen },
              {
                id: "repositories",
                label: "Repositories",
                icon: FolderGit2,
                count: repositories.length,
              },
              { id: "activity", label: "Activity", icon: Activity },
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

          {/* Contribution Heatmap Card (Overview & Activity) */}
          {(activeTab === "overview" || activeTab === "activity") && (
            <div className="rounded-3xl border border-white/80 bg-white/75 p-5 shadow-sm backdrop-blur-xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <GitCommit className="h-4 w-4 text-emerald-600" />
                    {graph.totalCommits} contributions in the last year
                  </h2>
                  <p className="text-xs text-slate-500">
                    {hoveredCell
                      ? `${hoveredCell.count} commit${hoveredCell.count === 1 ? "" : "s"} on ${hoveredCell.date.toLocaleDateString()}`
                      : "Hover any day square to inspect commit activity."}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                    <Flame className="h-3.5 w-3.5" />
                    Current streak: {graph.currentStreak}d
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                    Longest: {graph.longestStreak}d
                  </span>
                  <span className="rounded-full bg-violet-50 px-2.5 py-1 font-medium text-violet-700">
                    Active days: {graph.activeDays}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto pb-2">
                <div className="min-w-[700px]">
                  {/* Month axis */}
                  <div className="relative mb-1.5 ml-8 h-4 text-[10px] text-slate-400">
                    {monthLabels.map((m) => (
                      <span
                        key={`${m.label}-${m.index}`}
                        style={{ left: `${m.index * 14}px` }}
                        className="absolute top-0"
                      >
                        {m.label}
                      </span>
                    ))}
                  </div>

                  {/* Weekday labels + 53-week grid */}
                  <div className="flex gap-2">
                    <div className="flex flex-col justify-between py-0.5 text-[10px] text-slate-400">
                      {WEEK_DAYS.map((day, i) => (
                        <span
                          key={day}
                          className={`h-3 leading-3 ${
                            i % 2 === 1 ? "opacity-100" : "opacity-0"
                          }`}
                        >
                          {day}
                        </span>
                      ))}
                    </div>

                    <div className="grid grid-flow-col gap-[3px]">
                      {graph.weeks.map((week, wIdx) => (
                        <div key={wIdx} className="grid grid-rows-7 gap-[3px]">
                          {week.map((cell) => {
                            const level = cell.isFuture
                              ? 0
                              : getLevel(cell.count, graph.maxCount);
                            return (
                              <button
                                key={cell.key}
                                type="button"
                                disabled={cell.isFuture}
                                onMouseEnter={() => setHoveredCell(cell)}
                                onFocus={() => setHoveredCell(cell)}
                                title={
                                  cell.isFuture
                                    ? ""
                                    : `${cell.count} contributions on ${cell.key}`
                                }
                                className={`h-3 w-3 rounded-[3px] border transition ${
                                  cell.isFuture
                                    ? "border-transparent bg-transparent"
                                    : INTENSITY_CLASSES[level]
                                } hover:scale-125 hover:ring-2 hover:ring-violet-400/60`}
                              />
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-1.5 text-[10px] text-slate-500">
                <span>Less</span>
                {INTENSITY_CLASSES.map((cls, idx) => (
                  <span
                    key={idx}
                    className={`h-3 w-3 rounded-[3px] border ${cls}`}
                  />
                ))}
                <span>More</span>
              </div>
            </div>
          )}

          {/* Repositories Filter & Grid (Overview & Repositories) */}
          {(activeTab === "overview" || activeTab === "repositories") && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-slate-900">
                  {activeTab === "overview"
                    ? "Pinned & recent repositories"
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
          )}
        </section>
      </div>
    </div>
  );
}
