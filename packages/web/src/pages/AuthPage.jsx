import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useGoogleLogin } from "@react-oauth/google";
import { authApi } from "../lib/api";
import {
  GitBranch,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

const USERNAME_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HAS_GOOGLE_CLIENT_ID = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

export default function AuthPage({ initialMode = "login", onAuth, onAuthenticated }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState(initialMode); // "login" | "signup"

  const [username, setUsername] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const isSignup = mode === "signup";
  const isUsernameValid = !username || USERNAME_REGEX.test(username);
  const notifyAuth = onAuth ?? onAuthenticated;

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError("");
    setPassword("");
  };

  const googleLogin = useGoogleLogin({
    flow: "implicit",
    onSuccess: async (tokenResponse) => {
      setError("");
      setLoading(true);
      try {
        const response = await authApi.google(tokenResponse.access_token);
        await notifyAuth?.(response.data.user);
        navigate("/dashboard", { replace: true });
      } catch (authError) {
        setError(authError.response?.data?.error || "Google sign-in failed.");
      } finally {
        setLoading(false);
      }
    },
    onError: () => {
      setError("Google sign-in was cancelled or failed.");
    },
  });

  const handleGoogleAuth = () => {
    setError("");
    if (!HAS_GOOGLE_CLIENT_ID) {
      setError("Google sign-in is not configured yet. Set VITE_GOOGLE_CLIENT_ID.");
      return;
    }
    googleLogin();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (isSignup) {
      if (!username.trim() || !USERNAME_REGEX.test(username)) {
        setError("Username must use lowercase letters, numbers, or hyphens only.");
        return;
      }
      if (!identifier.trim() || !EMAIL_REGEX.test(identifier)) {
        setError("Please enter a valid email address.");
        return;
      }
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
    } else {
      if (!identifier.trim() || !password) {
        setError("Invalid email or password.");
        return;
      }
    }

    setLoading(true);
    try {
      const trimmedId = identifier.trim();
      const response = isSignup
        ? await authApi.register({ username: username.trim(), email: trimmedId, password })
        : await authApi.login({
            identifier: trimmedId,
            ...(trimmedId.includes("@") ? { email: trimmedId } : { username: trimmedId }),
            password,
          });
      await notifyAuth?.(response.data.user);
      navigate("/dashboard", { replace: true });
    } catch (authError) {
      setError(authError.response?.data?.error || "Authentication failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#F6F7FB] text-slate-800 flex flex-col items-center justify-center p-4 overflow-hidden">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-orb-slow absolute -top-24 -left-24 h-96 w-96 rounded-full bg-violet-400/25 blur-3xl" />
        <div className="animate-orb-slower absolute top-40 -right-24 h-[420px] w-[420px] rounded-full bg-sky-300/30 blur-3xl" />
        <div className="animate-orb-slow absolute bottom-10 left-1/3 h-80 w-80 rounded-full bg-emerald-300/25 blur-3xl" />
      </div>

      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #64748b 1px, transparent 1px), linear-gradient(to bottom, #64748b 1px, transparent 1px)",
          backgroundSize: "36px 36px",
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
        className="relative z-10 w-full max-w-[400px] space-y-6"
      >
        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-600 text-white shadow-lg shadow-violet-500/30 mb-4">
            <GitBranch className="h-5 w-5 stroke-[2.5]" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            {isSignup ? "Create your Version Hub account" : "Sign in to Version Hub"}
          </h1>
          <p className="mt-1.5 text-xs text-slate-500">
            Self-hosted Git history you can verify.
          </p>
        </div>

        <div className="rounded-3xl border border-white/80 bg-white/75 p-6 shadow-2xl shadow-slate-900/[0.06] backdrop-blur-xl">
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-4">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={handleGoogleAuth}
              disabled={loading}
              className="btn-light w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-slate-200/80 bg-white/90 px-4 py-2.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-white hover:border-violet-300 transition disabled:opacity-60"
            >
              <GoogleIcon />
              <span>{isSignup ? "Sign up with Google" : "Continue with Google"}</span>
            </motion.button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200/80" />
              <span className="mx-3 shrink-0 text-[10px] font-medium uppercase tracking-wider text-slate-400">
                or with email
              </span>
              <div className="flex-grow border-t border-slate-200/80" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-3" noValidate>
              {isSignup && (
                <div>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase())}
                      placeholder="username"
                      autoComplete="username"
                      disabled={loading}
                      className={`w-full rounded-xl border bg-white/90 pl-9 pr-3 py-2.5 text-xs font-mono text-slate-900 placeholder-slate-400 outline-none transition disabled:opacity-60 ${
                        isUsernameValid
                          ? "border-slate-200/80 focus:border-violet-500"
                          : "border-rose-400 focus:border-rose-500"
                      }`}
                    />
                  </div>
                  {username && (
                    <p
                      className={`mt-1 text-[11px] font-mono ${
                        isUsernameValid ? "text-slate-500" : "text-rose-600"
                      }`}
                    >
                      {isUsernameValid
                        ? `versionhub.local/${username}/your-repo`
                        : "Use lowercase letters, numbers, or hyphens only"}
                    </p>
                  )}
                </div>
              )}

              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={isSignup ? "email" : "text"}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={isSignup ? "Email address" : "Email or username"}
                  autoComplete={isSignup ? "email" : "username"}
                  disabled={loading}
                  className="w-full rounded-xl border border-slate-200/80 bg-white/90 pl-9 pr-3 py-2.5 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-violet-500 transition disabled:opacity-60"
                />
              </div>

              <div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isSignup ? "Create password (min 8 chars)" : "Password"}
                    autoComplete={isSignup ? "new-password" : "current-password"}
                    disabled={loading}
                    className="w-full rounded-xl border border-slate-200/80 bg-white/90 pl-9 pr-10 py-2.5 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-violet-500 transition disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {!isSignup && (
                  <div className="mt-1.5 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setError("Password reset is not implemented yet. Contact your administrator.")
                      }
                      className="text-[11px] font-medium text-violet-600 hover:text-violet-500 transition"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}
              </div>

              <motion.button
                type="submit"
                whileTap={{ scale: 0.97 }}
                disabled={loading}
                className="btn-light w-full inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-violet-500/25 hover:bg-violet-500 transition disabled:opacity-60"
              >
                <span>
                  {loading
                    ? isSignup
                      ? "Creating account..."
                      : "Signing in..."
                    : isSignup
                    ? "Create account"
                    : "Sign in"}
                </span>
                {!loading && <ArrowRight className="h-3.5 w-3.5" />}
              </motion.button>
            </form>
          </div>
        </div>

        <p className="text-center text-xs text-slate-500">
          {isSignup ? "Already have an account?" : "New to Version Hub?"}{" "}
          <button
            type="button"
            onClick={() => switchMode(isSignup ? "login" : "signup")}
            className="font-semibold text-violet-600 hover:text-violet-500 transition"
          >
            {isSignup ? "Sign in" : "Create an account"}
          </button>
        </p>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
          <span>Protected by hashed credentials & Google OAuth</span>
        </div>
      </motion.div>
    </div>
  );
}
