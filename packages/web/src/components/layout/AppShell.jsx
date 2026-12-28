import { useEffect, useMemo, useState } from "react";
import { Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  LayoutDashboard,
  FolderGit2,
  UserRound,
  KeyRound,
  Settings,
  PanelLeft,
  Search,
  Command,
  ShieldCheck,
  Plus,
  LogOut,
} from "lucide-react";
import { Avatar } from "../ui/DesignSystem";
import { authApi } from "../../lib/api";

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, path: "/dashboard" },
  { id: "repos", label: "New Repository", icon: FolderGit2, path: "/new" },
  { id: "profile", label: "Profile", icon: UserRound, path: "/profile" },
  { id: "tokens", label: "Access Tokens", icon: KeyRound, path: "/tokens" },
  { id: "settings", label: "Settings", icon: Settings, path: "/settings" },
];

export default function AppShell({ user, repositories = [], onLogout }) {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();

  const [expanded, setExpanded] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [query, setQuery] = useState("");

  const displayName = user?.displayName || user?.username || "User";
  const username = user?.username || "";
  const avatarUrl = user?.avatarUrl || null;

  const activeNav = (() => {
    const p = location.pathname;
    if (p === "/dashboard") return "dashboard";
    if (p === "/new") return "repos";
    if (p === "/tokens") return "tokens";
    if (p === "/settings") return "settings";
    if (p === "/profile" || (username && p === `/${username}`)) return "profile";
    if (params.owner && params.repo) return "dashboard";
    return "";
  })();

  const breadcrumb = useMemo(() => {
    const p = location.pathname;
    if (p === "/dashboard") return ["VersionHub", "Dashboard"];
    if (p === "/new") return ["VersionHub", "New repository"];
    if (p === "/tokens") return ["VersionHub", "Access tokens"];
    if (p === "/settings") return ["VersionHub", "Settings"];
    if (p === "/profile") return ["VersionHub", username || "Profile"];
    if (params.owner && params.repo) {
      const segs = [params.owner, params.repo];
      if (params.hash) segs.push("commit", params.hash.slice(0, 7));
      else if (params.id) segs.push("reviews", `#${params.id}`);
      return segs;
    }
    if (params.username) return ["Developers", params.username];
    return ["VersionHub"];
  }, [location.pathname, params, username]);

  const quickJumps = useMemo(() => {
    const base = [
      { label: "Dashboard & Repositories", kind: "Page", path: "/dashboard" },
      { label: "Create new repository", kind: "Action", path: "/new" },
      {
        label: "Public profile",
        kind: "Page",
        path: username ? `/${username}` : "/profile",
      },
      { label: "Developer tokens", kind: "Settings", path: "/tokens" },
      { label: "Account settings", kind: "Settings", path: "/settings" },
    ];
    const repoItems = repositories.map((r) => {
      const ownerName = r.owner?.username || username;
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
      : all.slice(0, 10);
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
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setCmdOpen(false);
        setQuery("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="relative flex min-h-screen overflow-x-clip bg-[#F6F7FB] font-sans text-slate-800">
      {/* Ambient background orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-orb-slow absolute -top-24 -left-24 h-96 w-96 rounded-full bg-violet-400/20 blur-3xl" />
        <div className="animate-orb-slower absolute top-40 -right-24 h-[420px] w-[420px] rounded-full bg-sky-300/25 blur-3xl" />
        <div className="animate-orb-slow absolute bottom-10 left-1/3 h-80 w-80 rounded-full bg-emerald-300/20 blur-3xl" />
      </div>

      {/* Left navigation rail */}
      <aside
        className={`sticky top-0 z-30 flex h-screen shrink-0 flex-col border-r border-white/80 bg-white/65 shadow-sm shadow-slate-900/[0.03] backdrop-blur-xl transition-all duration-200 ${
          expanded ? "w-[232px]" : "w-[64px]"
        }`}
      >
        <div className="flex h-16 items-center border-b border-slate-200/70 px-4">
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            className="flex items-center gap-2.5 overflow-hidden text-left"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white shadow-md shadow-violet-500/30">
              <ShieldCheck className="h-4 w-4" />
            </div>
            {expanded && (
              <div className="truncate">
                <p className="text-sm font-bold tracking-tight text-slate-900">
                  VersionHub
                </p>
                <p className="text-[10px] text-slate-500">verified history</p>
              </div>
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-2.5">
          {NAV_ITEMS.map(({ id, label, icon: Icon, path }) => {
            const active = activeNav === id;
            const target =
              id === "profile" && username ? `/${username}` : path;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(target)}
                title={!expanded ? label : undefined}
                className={`btn-light flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "border-transparent bg-violet-600 text-white shadow-md shadow-violet-500/25"
                    : "border-transparent text-slate-600 hover:bg-white/80 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {expanded && <span className="truncate">{label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="space-y-1 border-t border-slate-200/70 p-2.5">
          <button
            type="button"
            onClick={handleLogout}
            title={!expanded ? "Sign out" : undefined}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-medium text-slate-500 transition hover:bg-rose-50 hover:text-rose-700"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {expanded && <span>Sign out</span>}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-medium text-slate-500 transition hover:bg-white/80 hover:text-slate-800"
          >
            <PanelLeft className="h-4 w-4" />
            {expanded && <span>Collapse rail</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 h-16 border-b border-white/80 bg-white/65 shadow-sm shadow-slate-900/[0.03] backdrop-blur-xl">
          <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-4 px-6">
            <div className="flex min-w-0 items-center gap-1.5 truncate text-sm">
              {breadcrumb.map((seg, i) => (
                <span key={`${seg}-${i}`} className="flex items-center gap-1.5">
                  {i > 0 && <span className="text-slate-400">/</span>}
                  <span
                    className={
                      i === breadcrumb.length - 1
                        ? "font-bold text-slate-900"
                        : "text-slate-500"
                    }
                  >
                    {seg}
                  </span>
                </span>
              ))}
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => navigate("/new")}
                className="btn-light hidden items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-violet-500/25 transition hover:bg-violet-500 sm:inline-flex"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New</span>
              </button>

              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                className="btn-light hidden items-center gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-1.5 text-xs text-slate-500 shadow-sm transition hover:border-violet-400 hover:text-slate-800 sm:flex"
              >
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <span>Search VersionHub...</span>
                <kbd className="ml-2 inline-flex items-center gap-0.5 rounded-md border border-slate-200/80 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                  <Command className="h-2.5 w-2.5" />K
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => navigate(username ? `/${username}` : "/profile")}
                title="View profile"
                className="shrink-0"
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={displayName}
                    className="h-8 w-8 rounded-full object-cover shadow-sm ring-2 ring-white"
                  />
                ) : (
                  <Avatar name={displayName} initials={username.slice(0, 2).toUpperCase()} />
                )}
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-6 py-6">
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
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/30 pt-24 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/80 bg-white/95 shadow-2xl shadow-slate-900/15 backdrop-blur-xl"
          >
            <div className="flex items-center gap-3 border-b border-slate-200/80 px-4 py-3">
              <Search className="h-4 w-4 text-violet-600" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to repositories, profile, settings, or tokens..."
                className="w-full bg-transparent text-sm text-slate-900 placeholder-slate-400 outline-none"
              />
            </div>
            <div className="max-h-72 space-y-1 overflow-y-auto p-2 text-xs text-slate-700">
              {quickJumps.length === 0 ? (
                <p className="px-2.5 py-4 text-center text-slate-400">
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
                    className="flex w-full justify-between rounded-xl px-2.5 py-2 transition hover:bg-violet-50 hover:text-violet-700"
                  >
                    <span className="truncate font-medium">{item.label}</span>
                    <span className="shrink-0 text-slate-400">{item.kind}</span>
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
