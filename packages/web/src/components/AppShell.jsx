import { useState, useEffect } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import {
  CalendarCheck2,
  FolderGit2,
  GitPullRequestDraft,
  KeyRound,
  Settings,
  PanelLeft,
  Search,
  GitBranch,
  ChevronDown,
  Command,
  ShieldCheck,
  Plus,
  LogOut,
} from "lucide-react";
import { Avatar, SyncPill } from "./DesignSystem";
import { authApi } from "../lib/api";

const NAV_ITEMS = [
  { id: "today", label: "Today", icon: CalendarCheck2, path: "/" },
  { id: "repos", label: "Repositories", icon: FolderGit2, path: "/" },
  { id: "reviews", label: "Reviews", icon: GitPullRequestDraft, path: "/" },
  { id: "tokens", label: "Tokens", icon: KeyRound, path: "/settings" },
  { id: "settings", label: "Settings", icon: Settings, path: "/settings" },
];

export default function AppShell({
  user,
  onLogout,
  repository = null,
  branches = [],
  activeNav = "repos",
  onNavChange,
  breadcrumb = [],
  activeBranch = "",
  onBranchChange,
  children,
}) {
  const navigate = useNavigate();
  const displayName = user?.displayName || "User";
  const username = user?.username || "";
  const avatarUrl = user?.avatarUrl || null;
  const [expanded, setExpanded] = useState(false);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

  const handleNav = (id, path) => {
    if (path) navigate(path);
    onNavChange?.(id);
  };

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Clear local session even if cookie already expired
    } finally {
      onLogout?.();
      navigate("/auth", { replace: true });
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
        setBranchMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#F6F7FB] text-slate-800 font-sans flex">
      {/* Moving Ambient Light Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-orb-slow absolute -top-24 -left-24 h-96 w-96 rounded-full bg-violet-400/20 blur-3xl" />
        <div className="animate-orb-slower absolute top-40 -right-24 h-[420px] w-[420px] rounded-full bg-sky-300/25 blur-3xl" />
        <div className="animate-orb-slow absolute bottom-10 left-1/3 h-80 w-80 rounded-full bg-emerald-300/20 blur-3xl" />
      </div>

      {/* Slim Left Icon Rail (64px -> 240px) */}
      <aside
        className={`sticky top-0 h-screen shrink-0 border-r border-white/80 bg-white/65 backdrop-blur-xl shadow-sm shadow-slate-900/[0.03] flex flex-col transition-all duration-200 z-30 ${
          expanded ? "w-[240px]" : "w-[64px]"
        }`}
      >
        <div className="flex h-16 items-center justify-between px-4 border-b border-slate-200/70">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="flex items-center gap-2.5 overflow-hidden text-left"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white shadow-md shadow-violet-500/30">
              <ShieldCheck className="h-4 w-4" />
            </div>
            {expanded && (
              <div className="truncate">
                <p className="text-sm font-bold tracking-tight text-slate-900">Version Hub</p>
                <p className="text-[10px] text-slate-500">v1.0 · verified history</p>
              </div>
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-2.5">
          {NAV_ITEMS.map(({ id, label, icon: Icon, path }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNav(id, path)}
                title={!expanded ? label : undefined}
                className={`btn-light flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-violet-600 text-white shadow-md shadow-violet-500/25 border border-transparent"
                    : "text-slate-600 hover:bg-white/80 hover:text-slate-900 border border-transparent"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {expanded && <span className="truncate">{label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-2.5 border-t border-slate-200/70 space-y-1">
          <button
            type="button"
            onClick={handleLogout}
            title={!expanded ? "Sign out" : undefined}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-700 transition"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {expanded && <span>Sign out</span>}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-medium text-slate-500 hover:bg-white/80 hover:text-slate-800 transition"
          >
            <PanelLeft className="h-4 w-4" />
            {expanded && <span>Collapse rail</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 border-b border-white/80 bg-white/65 backdrop-blur-xl shadow-sm shadow-slate-900/[0.03]">
          <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-4 px-6">
            {/* Left: Breadcrumb + Branch Switcher + Sync Pill */}
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-1.5 text-sm truncate">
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

              <div className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => setBranchMenuOpen((o) => !o)}
                  className="btn-light inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-violet-400 hover:text-violet-700 transition shadow-sm"
                >
                  <GitBranch className="h-3.5 w-3.5 text-violet-600" />
                  <span>{activeBranch || "main"}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                </button>
                {branchMenuOpen && (
                  <div className="absolute left-0 mt-2 w-56 rounded-2xl border border-white/80 bg-white/90 p-1.5 shadow-xl shadow-slate-900/10 backdrop-blur-xl">
                    <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Switch branch
                    </p>
                    {branches.length === 0 ? (
                      <p className="px-2.5 py-2 text-xs text-slate-400">No branches yet</p>
                    ) : (
                      branches.map((b) => (
                        <button
                          key={b.name}
                          type="button"
                          onClick={() => {
                            onBranchChange?.(b.name);
                            setBranchMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition ${
                            b.name === activeBranch
                              ? "bg-violet-100 text-violet-700 font-semibold"
                              : "text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                b.name === activeBranch ? "bg-violet-600" : "bg-slate-300"
                              }`}
                            />
                            {b.name}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {b.commitHash || ""}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="hidden lg:block">
                <SyncPill label={repository?.syncStatus || ""} />
              </div>
            </div>

            {/* Right: + New + Ctrl+K Search + Avatar */}
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate("/?new=1")}
                className="btn-light hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-violet-500/25 hover:bg-violet-500 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New</span>
              </button>

              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                className="btn-light hidden sm:flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-1.5 text-xs text-slate-500 hover:border-violet-400 hover:text-slate-800 transition shadow-sm"
              >
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <span>Search Version Hub...</span>
                <kbd className="ml-2 inline-flex items-center gap-0.5 rounded-md bg-slate-100 border border-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                  <Command className="h-2.5 w-2.5" />K
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => navigate(username ? `/${username}` : "/settings")}
                title="View profile"
                className="shrink-0"
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={displayName}
                    className="h-8 w-8 rounded-full object-cover ring-2 ring-white shadow-sm"
                  />
                ) : (
                  <Avatar name={displayName} initials={username.slice(0, 2)} />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Centered 1200px Content Column */}
        <main className="mx-auto w-full max-w-[1200px] flex-1 px-6 py-6">
          {children ?? <Outlet />}
        </main>
      </div>

      {/* Ctrl+K Command Palette */}
      {cmdOpen && (
        <div
          onClick={() => setCmdOpen(false)}
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/30 pt-24 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-white/80 bg-white/90 shadow-2xl shadow-slate-900/15 backdrop-blur-xl overflow-hidden"
          >
            <div className="flex items-center gap-3 border-b border-slate-200/80 px-4 py-3">
              <Search className="h-4 w-4 text-violet-600" />
              <input
                autoFocus
                placeholder="Jump to repositories, profile, settings, or tokens..."
                className="w-full bg-transparent text-sm text-slate-900 placeholder-slate-400 outline-none"
              />
            </div>
            <div className="p-2 text-xs text-slate-700 space-y-1">
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Quick jumps
              </p>
              {[
                { label: "Dashboard & Repositories", kind: "Page", path: "/" },
                { label: "Create new repository", kind: "Action", path: "/?new=1" },
                {
                  label: "Public profile",
                  kind: "Page",
                  path: username ? `/${username}` : "/settings",
                },
                { label: "Access Tokens & Settings", kind: "Settings", path: "/settings" },
              ].map((item) => (
                <button
                  key={item.path + item.label}
                  type="button"
                  onClick={() => {
                    navigate(item.path);
                    setCmdOpen(false);
                  }}
                  className="flex w-full justify-between rounded-xl px-2.5 py-2 hover:bg-violet-50 hover:text-violet-700 transition"
                >
                  <span>{item.label}</span>
                  <span className="text-slate-400">{item.kind}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
