import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { GitBranch, KeyRound, LogOut, LayoutGrid, UserRound } from "lucide-react";
import { authApi } from "../lib/api";

export default function Navbar({ user, setUser }) {
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await authApi.logout();
      setUser(null);
      navigate("/auth");
    } catch (err) {
      console.error("Logout failed:", err);
    }
  };

  const navLinks = [
    { to: "/", label: "Repositories", icon: LayoutGrid },
    { to: "/tokens", label: "Tokens", icon: KeyRound },
    { to: "/profile", label: "Profile", icon: UserRound },
  ];

  return (
    <header className="sticky top-4 z-50 px-4">
      <motion.nav
        initial={{ y: -12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="glass mx-auto flex max-w-6xl items-center justify-between rounded-full px-5 py-3 shadow-lg shadow-black/30"
      >
        <Link to="/" className="flex items-center gap-2.5 text-slate-100">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-500/20 text-sky-400">
            <GitBranch size={18} />
          </div>
          <span className="text-sm font-semibold tracking-wide">VersionHub</span>
        </Link>

        {user && (
          <div className="flex items-center gap-2">
            {navLinks.map(({ to, label, icon: Icon }) => {
              const active = location.pathname === to;
              return (
                <Link
                  key={to}
                  to={to}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-sky-500/20 text-sky-300"
                      : "text-slate-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Icon size={14} />
                  {label}
                </Link>
              );
            })}

            <div className="mx-1 h-4 w-px bg-slate-700/70" />

            <span className="hidden text-xs text-slate-400 sm:inline">
              @{user?.username || "user"}
            </span>

            <button
              onClick={handleLogout}
              className="flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-700/70 px-3 py-1.5 text-xs text-slate-300 transition hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300"
            >
              <LogOut size={13} />
              Logout
            </button>
          </div>
        )}
      </motion.nav>
    </header>
  );
}
