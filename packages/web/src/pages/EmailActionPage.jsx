import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { CheckCircle2, AlertCircle, Lock, MailCheck, ArrowRight } from "lucide-react";
import { authApi } from "../lib/api";

export default function EmailActionPage({ mode = "verify", onUserUpdate }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [state, setState] = useState({ status: mode === "verify" ? "working" : "idle", message: "" });
  const effectiveState =
    mode === "verify" && !token
      ? { status: "error", message: "Missing verification token." }
      : state;

  useEffect(() => {
    if (mode !== "verify" || !token) return;
    let active = true;
    authApi
      .confirmVerificationEmail(token)
      .then(({ data }) => {
        if (!active) return;
        if (data?.user) onUserUpdate?.(data.user);
        setState({ status: "success", message: "Your email address has been verified!" });
      })
      .catch((err) => {
        if (!active) return;
        setState({
          status: "error",
          message: err.response?.data?.error || "Verification link is invalid or expired.",
        });
      });
    return () => {
      active = false;
    };
  }, [mode, onUserUpdate, token]);

  const handleReset = async (e) => {
    e.preventDefault();
    if (!token) {
      setState({ status: "error", message: "Missing reset token." });
      return;
    }
    if (password.length < 8) {
      setState({ status: "error", message: "Password must be at least 8 characters." });
      return;
    }
    if (password !== confirmPassword) {
      setState({ status: "error", message: "Passwords do not match." });
      return;
    }
    setState({ status: "working", message: "" });
    try {
      const { data } = await authApi.resetPassword(token, password);
      setState({ status: "success", message: data?.message || "Password reset complete!" });
      setTimeout(() => navigate("/login", { replace: true }), 1800);
    } catch (err) {
      setState({
        status: "error",
        message: err.response?.data?.error || "Failed to reset password.",
      });
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[#080c16] p-4 text-slate-200">
      <div className="bg-dev-grid pointer-events-none absolute inset-0 opacity-60" />
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel relative z-10 w-full max-w-md space-y-5 rounded-3xl p-7 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-sky-500 text-white">
          {mode === "verify" ? <MailCheck className="h-6 w-6" /> : <Lock className="h-6 w-6" />}
        </div>

        <h1 className="text-xl font-bold text-white">
          {mode === "verify" ? "Email verification" : "Choose a new password"}
        </h1>

        {effectiveState.status === "working" && (
          <p className="text-xs text-slate-400">
            {mode === "verify" ? "Confirming your token..." : "Updating your password..."}
          </p>
        )}

        {effectiveState.status === "success" && (
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{effectiveState.message}</span>
            </div>
            <Link
              to={mode === "verify" ? "/dashboard" : "/login"}
              className="btn-light inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-5 py-2.5 text-xs font-semibold text-white"
            >
              {mode === "verify" ? "Go to dashboard" : "Sign in"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        {effectiveState.status === "error" && (
          <div className="space-y-3">
            <div className="flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{effectiveState.message}</span>
            </div>
            <Link to="/login" className="text-xs font-medium text-violet-400 hover:underline">
              Back to sign in
            </Link>
          </div>
        )}

        {mode === "reset" && effectiveState.status !== "success" && (
          <form onSubmit={handleReset} className="space-y-3 text-left">
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs text-white outline-none focus:border-violet-500"
            />
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs text-white outline-none focus:border-violet-500"
            />
            <button
              type="submit"
              disabled={state.status === "working"}
              className="btn-light w-full rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 py-2.5 text-xs font-semibold text-white disabled:opacity-60"
            >
              Update password
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
