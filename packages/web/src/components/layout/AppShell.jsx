import { useEffect, useMemo, useState } from "react";
import { Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  LayoutDashboard,
  FolderGit2,
  GitPullRequest,
  CircleDot,
  MessageSquare,
  Compass,
  Building2,
  UserRound,
  KeyRound,
  Settings,
  PanelLeft,
  Search,
  Command,
  GitBranch,
  Plus,
  LogOut,
  Bell,
  Menu,
  X,
  CheckCheck,
  MailWarning,
} from "lucide-react";
import { Avatar } from "../ui/DesignSystem";
import { authApi, workspaceApi } from "../../lib/api";

const PRIMARY_NAV = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, path: "/dashboard" },
  { id: "repositories", label: "Repositories", icon: FolderGit2, path: "/repositories" },
  { id: "orgs", label: "Organizations", icon: Building2, path: "/orgs" },
  { id: "pulls", label: "Pull Requests", icon: GitPullRequest, path: "/pull-requests", badge: "PRs" },
  { id: "issues", label: "Issues", icon: CircleDot, path: "/issues" },
  { id: "discussions", label: "Discussions", icon: MessageSquare, path: "/discussions" },
  { id: "explore", label: "Explore", icon: Compass, path: "/explore" },
  { id: "search", label: "Code Search", icon: Search, path: "/search" },
];

const ACCOUNT_NAV = [
  { id: "profile", label: "Profile", icon: UserRound, path: "/profile" },
  { id: "tokens", label: "Access Tokens", icon: KeyRound, path: "/tokens" },
  { id: "settings", label: "Settings", icon: Settings, path: "/settings" },
];

export default function AppShell({ user, repositories = [], onLogout }) {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();

  const [expanded, setExpanded] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [query, setQuery] = useState("");

  const displayName = user?.displayName || user?.username || "Guest";
  const username = user?.username || "";
  const avatarUrl = user?.avatarUrl || null;
  const unreadCount = notifications.filter((n) => n.unread).length;

  const activeNav = (() => {
    const p = location.pathname;
    if (p === "/dashboard") return "dashboard";
    if (p === "/repositories" || p === "/new") return "repositories";
    if (p.startsWith("/orgs")) return "orgs";
    if (p === "/pull-requests") return "pulls";
    if (p === "/issues") return "issues";
    if (p === "/discussions") return "discussions";
    if (p === "/explore") return "explore";
    if (p === "/search") return "search";
    if (p === "/tokens") return "tokens";
    if (p === "/settings") return "settings";
    if (p === "/profile" || (username && p === `/${username}`)) return "profile";
    if (params.owner && params.repo) return "repositories";
    return "";
  })();

  const breadcrumb = useMemo(() => {
    const p = location.pathname;
    if (p === "/dashboard") return ["VersionHub", "Dashboard"];
    if (p === "/repositories") return ["VersionHub", "Repositories"];
    if (p === "/new") return ["VersionHub", "New Repository"];
    if (p === "/pull-requests") return ["VersionHub", "Pull Requests"];
    if (p === "/issues") return ["VersionHub", "Issues"];
    if (p === "/discussions") return ["VersionHub", "Discussions"];
    if (p === "/explore") return ["VersionHub", "Explore"];
    if (p === "/search") return ["VersionHub", "Search"];
    if (p === "/orgs") return ["VersionHub", "Organizations"];
    if (p.startsWith("/orgs/") && params.slug) return ["Organizations", params.slug];
    if (p === "/tokens") return ["VersionHub", "Access Tokens"];
    if (p === "/settings") return ["VersionHub", "Settings"];
    if (p === "/profile") return ["VersionHub", username || "Profile"];
    if (params.owner && params.repo) {
      const segs = [params.owner, params.repo];
      if (params.hash) segs.push("commit", params.hash.slice(0, 7));
      else if (params.id) segs.push("reviews", `#${params.id}`);
      return segs;
    }
    if (params.username) return ["Developers", `@${params.username}`];
    return ["VersionHub"];
  }, [location.pathname, params, username]);

  const quickJumps = useMemo(() => {
    const base = [
      { label: "Dashboard & Overview", kind: "Page", path: "/dashboard" },
      { label: "All Repositories", kind: "Page", path: "/repositories" },
      { label: "Create new repository", kind: "Action", path: "/new" },
      { label: "Pull Requests", kind: "Collab", path: "/pull-requests" },
      { label: "Issues Tracker", kind: "Collab", path: "/issues" },
      { label: "Discussions", kind: "Collab", path: "/discussions" },
      { label: "Organizations & Teams", kind: "Page", path: "/orgs" },
      { label: "Full-Text Code Search", kind: "Search", path: "/search" },
      { label: "Explore Community", kind: "Discover", path: "/explore" },
      {
        label: "Developer Profile",
        kind: "Profile",
        path: username ? `/${username}` : "/profile",
      },
      { label: "Personal Access Tokens", kind: "Settings", path: "/tokens" },
      { label: "Account Settings", kind: "Settings", path: "/settings" },
    ];
    const repoItems = repositories.map((r) => {
      const ownerName = r.org?.slug || r.owner?.username || username;
      return {
        label: `${ownerName}/${r.slug}`,
        kind: "Repository",
        path: `/${ownerName}/${r.slug}`,
      };
    });
    const q = query.trim().toLowerCase();
    const all = [...base, ...repoItems];
    return q
      ? all.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.kind.toLowerCase().includes(q)
        )
      : all.slice(0, 12);
  }, [query, repositories, username]);

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Clear local session even if cookie already expired
    } finally {
      onLogout?.();
      navigate("/login", { replace: true });
    }
  };

  useEffect(() => {
    if (!user) return;
    let active = true;
    workspaceApi
      .notifications()
      .then((res) => {
        if (active) setNotifications(res.data?.notifications ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setCmdOpen(false);
        setNotifOpen(false);
        setMobileNavOpen(false);
        setQuery("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const renderSidebarLinks = (isExpanded, onNavigate) => (
    <>
      <div className="space-y-1">
        {isExpanded && (
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>
        )}
        {PRIMARY_NAV.map(({ id, label, icon: Icon, path }) => {
          const active = activeNav === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                navigate(path);
                onNavigate?.();
              }}
              title={!isExpanded ? label : undefined}
              className={`btn-light flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition ${
                active
                  ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-600/25"
                  : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-100"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {isExpanded && <span className="truncate">{label}</span>}
            </button>
          );
        })}
      </div>

      {user && (
        <div className="mt-5 space-y-1 border-t border-slate-800/80 pt-4">
          {isExpanded && (
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Account
            </p>
          )}
          {ACCOUNT_NAV.map(({ id, label, icon: Icon, path }) => {
            const active = activeNav === id;
            const target = id === "profile" && username ? `/${username}` : path;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  navigate(target);
                  onNavigate?.();
                }}
                title={!isExpanded ? label : undefined}
                className={`btn-light flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition ${
                  active
                    ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-600/25"
                    : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-100"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {isExpanded && <span className="truncate">{label}</span>}
              </button>
            );
          })}
        </div>
      )}
    </>
  );

  return (
    <div className="relative flex min-h-screen overflow-x-clip bg-[#080c16] text-slate-200">
      {/* Ambient background glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-orb-slow absolute -top-28 -left-24 h-96 w-96 rounded-full bg-violet-600/15 blur-3xl" />
        <div className="animate-orb-slower absolute top-40 -right-24 h-[420px] w-[420px] rounded-full bg-sky-500/10 blur-3xl" />
      </div>

      {/* Desktop Left Rail */}
      <aside
        className={`sticky top-0 z-30 hidden h-screen shrink-0 flex-col border-r border-slate-800/80 bg-[#0b101d]/90 backdrop-blur-xl transition-all duration-200 md:flex ${
          expanded ? "w-[232px]" : "w-[68px]"
        }`}
      >
        <div className="flex h-16 items-center border-b border-slate-800/80 px-4">
          <button
            type="button"
            onClick={() => navigate(user ? "/dashboard" : "/")}
            className="flex items-center gap-2.5 overflow-hidden text-left"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-sky-500 text-white shadow-md shadow-violet-600/30">
              <GitBranch className="h-4 w-4 stroke-[2.5]" />
            </div>
            {expanded && (
              <div className="truncate">
                <p className="text-sm font-bold tracking-tight text-white">
                  VersionHub
                </p>
                <p className="text-[10px] text-slate-400">verified git host</p>
              </div>
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3">
          {renderSidebarLinks(expanded)}
        </nav>

        <div className="space-y-1 border-t border-slate-800/80 p-3">
          {user && (
            <button
              type="button"
              onClick={handleLogout}
              title={!expanded ? "Sign out" : undefined}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-medium text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-300"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {expanded && <span>Sign out</span>}
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-medium text-slate-400 transition hover:bg-slate-800/70 hover:text-slate-200"
          >
            <PanelLeft className="h-4 w-4" />
            {expanded && <span>Collapse rail</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm md:hidden"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-64 flex-col border-r border-slate-800 bg-[#0b101d] p-4"
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-sky-500 text-white">
                  <GitBranch className="h-4 w-4" />
                </div>
                <span className="text-sm font-bold text-white">VersionHub</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto">
              {renderSidebarLinks(true, () => setMobileNavOpen(false))}
            </nav>
            {user && (
              <button
                type="button"
                onClick={handleLogout}
                className="mt-4 flex items-center gap-2 rounded-xl border border-slate-800 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            )}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 h-16 border-b border-slate-800/80 bg-[#0b101d]/80 backdrop-blur-xl">
          <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:text-white md:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </button>

              <div className="flex min-w-0 items-center gap-1.5 truncate text-sm">
                {breadcrumb.map((seg, i) => (
                  <span key={`${seg}-${i}`} className="flex items-center gap-1.5">
                    {i > 0 && <span className="text-slate-600">/</span>}
                    <span
                      className={
                        i === breadcrumb.length - 1
                          ? "font-semibold text-slate-100"
                          : "text-slate-400"
                      }
                    >
                      {seg}
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                className="hidden items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-400 transition hover:border-violet-500/50 hover:text-slate-200 sm:flex"
              >
                <Search className="h-3.5 w-3.5 text-slate-500" />
                <span>Search repositories...</span>
                <kbd className="ml-2 inline-flex items-center gap-0.5 rounded-md border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                  <Command className="h-2.5 w-2.5" />K
                </kbd>
              </button>

              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate("/new")}
                    className="btn-light hidden items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-violet-600/25 transition hover:brightness-110 sm:inline-flex"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New</span>
                  </button>

                  {/* Notifications Popover */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setNotifOpen((v) => !v)}
                      className="relative rounded-xl border border-slate-800 bg-slate-900/90 p-2 text-slate-300 transition hover:border-violet-500/50 hover:text-white"
                      aria-label="Notifications"
                    >
                      <Bell className="h-4 w-4" />
                      {unreadCount > 0 && (
                        <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-violet-600 text-[9px] font-bold text-white">
                          {unreadCount}
                        </span>
                      )}
                    </button>

                    {notifOpen && (
                      <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-800 bg-[#0e1526] shadow-2xl">
                        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
                          <span className="text-xs font-bold text-slate-100">
                            Notifications
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setNotifications((prev) =>
                                prev.map((n) => ({ ...n, unread: false }))
                              );
                              workspaceApi.markAllNotificationsRead().catch(() => {});
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-violet-400 hover:text-violet-300"
                          >
                            <CheckCheck className="h-3 w-3" />
                            Mark all read
                          </button>
                        </div>
                        <div className="divide-y divide-slate-800/80 max-h-72 overflow-y-auto">
                          {notifications.length === 0 ? (
                            <p className="px-4 py-6 text-center text-xs text-slate-500">
                              You&apos;re all caught up.
                            </p>
                          ) : (
                            notifications.map((n) => (
                              <button
                                key={n.id}
                                type="button"
                                onClick={() => {
                                  if (n.unread) {
                                    setNotifications((prev) =>
                                      prev.map((item) =>
                                        item.id === n.id
                                          ? { ...item, unread: false }
                                          : item
                                      )
                                    );
                                    workspaceApi
                                      .markNotificationRead(n.id)
                                      .catch(() => {});
                                  }
                                  if (n.link) {
                                    navigate(n.link);
                                    setNotifOpen(false);
                                  }
                                }}
                                className={`block w-full px-4 py-3 text-left text-xs transition hover:bg-slate-800/50 ${
                                  n.unread ? "bg-violet-500/5" : ""
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-200">
                                    {n.title}
                                  </span>
                                  <span className="shrink-0 text-[10px] text-slate-500">
                                    {n.createdAt
                                      ? new Date(n.createdAt).toLocaleDateString()
                                      : ""}
                                  </span>
                                </div>
                                <p className="mt-1 text-[11px] text-slate-400">
                                  {n.detail}
                                </p>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(username ? `/${username}` : "/profile")}
                    title="View profile"
                    className="shrink-0"
                  >
                    <Avatar
                      name={displayName}
                      avatarUrl={avatarUrl}
                      initials={username.slice(0, 2).toUpperCase()}
                    />
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate("/login")}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-violet-500/50"
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/signup")}
                    className="rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
                  >
                    Get started
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6">
          {user && !user.emailVerifiedAt && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              <span className="inline-flex items-center gap-2">
                <MailWarning className="h-4 w-4 shrink-0 text-amber-400" />
                Your email address ({user.email}) is not verified yet.
              </span>
              <button
                type="button"
                onClick={() => navigate("/settings")}
                className="font-semibold text-amber-300 underline hover:text-white"
              >
                Verify in Settings
              </button>
            </div>
          )}
          <Outlet />
        </main>
      </div>

      {/* Ctrl+K Command Palette */}
      {cmdOpen && (
        <div
          onClick={() => {
            setCmdOpen(false);
            setQuery("");
          }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/75 pt-24 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0d1322] shadow-2xl"
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = query.trim();
                if (!q) return;
                navigate(`/search?q=${encodeURIComponent(q)}`);
                setCmdOpen(false);
                setQuery("");
              }}
              className="flex items-center gap-3 border-b border-slate-800 px-4 py-3"
            >
              <Search className="h-4 w-4 text-violet-400" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search code, repos, PRs or jump anywhere... (Enter to search)"
                className="w-full bg-transparent text-sm text-slate-100 placeholder-slate-500 outline-none"
              />
              {query.trim() && (
                <button
                  type="submit"
                  className="shrink-0 rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-500"
                >
                  Search
                </button>
              )}
            </form>
            <div className="max-h-72 space-y-1 overflow-y-auto p-2 text-xs text-slate-300">
              {quickJumps.length === 0 ? (
                <p className="px-2.5 py-4 text-center text-slate-500">
                  No matching results.
                </p>
              ) : (
                quickJumps.map((item) => (
                  <button
                    key={item.path + item.label}
                    type="button"
                    onClick={() => {
                      navigate(item.path);
                      setCmdOpen(false);
                      setQuery("");
                    }}
                    className="flex w-full justify-between rounded-xl px-3 py-2 transition hover:bg-violet-500/15 hover:text-violet-200"
                  >
                    <span className="truncate font-medium">{item.label}</span>
                    <span className="shrink-0 text-slate-500">{item.kind}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
