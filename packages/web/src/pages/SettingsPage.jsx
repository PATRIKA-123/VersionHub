import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  User,
  KeyRound,
  Shield,
  Terminal,
  SlidersHorizontal,
  Save,
  Check,
  Copy,
  Trash2,
  Plus,
  AlertCircle,
  AlertTriangle,
  LogOut,
  Download,
  Bell,
  Lock,
  Box,
  MailCheck,
  ShieldCheck,
} from "lucide-react";
import { authApi, tokenApi } from "../lib/api";
import Avatar3DPicker from "../components/profile/Avatar3DPicker";
import { ConfirmDialog } from "../components/ui/DesignSystem";

const SECTIONS = [
  { id: "profile", label: "Public profile", icon: User },
  { id: "account", label: "Account", icon: Shield },
  { id: "appearance", label: "Appearance", icon: SlidersHorizontal },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "security", label: "Security", icon: Lock },
  { id: "tokens", label: "Developer tokens", icon: KeyRound },
  { id: "cli", label: "CLI setup", icon: Terminal },
];

const PREFS_KEY = "vh_user_preferences_v1";

export default function SettingsPage({
  initialTab = "profile",
  user,
  onUserUpdate,
  onLogout,
}) {
  const navigate = useNavigate();
  const [section, setSection] = useState(initialTab);

  const [profile, setProfile] = useState({
    displayName: user?.displayName || "",
    bio: user?.bio || "",
    location: user?.location || "",
    website: user?.website || "",
    avatarUrl: user?.avatarUrl || "",
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);

  const [tokensState, setTokensState] = useState({
    loaded: false,
    tokens: [],
    error: "",
  });
  const [tokenName, setTokenName] = useState("");
  const [tokenScopes, setTokenScopes] = useState(["repo:read", "repo:write"]);
  const [tokenExpiry, setTokenExpiry] = useState("90");
  const [creatingToken, setCreatingToken] = useState(false);
  const [newRawToken, setNewRawToken] = useState("");
  const [tokenActionError, setTokenActionError] = useState("");
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [revoking, setRevoking] = useState(false);
  const [copiedId, setCopiedId] = useState("");

  // Email verification state
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState("");
  const [verifyPreviewUrl, setVerifyPreviewUrl] = useState("");
  const [verifyError, setVerifyError] = useState("");

  // Real TOTP 2FA state
  const [twoFaSetup, setTwoFaSetup] = useState(null); // { secret, qrCodeDataUrl }
  const [twoFaCode, setTwoFaCode] = useState("");
  const [twoFaDisablePassword, setTwoFaDisablePassword] = useState("");
  const [twoFaDisableCode, setTwoFaDisableCode] = useState("");
  const [backupCodes, setBackupCodes] = useState([]);
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [twoFaError, setTwoFaError] = useState("");
  const [twoFaNotice, setTwoFaNotice] = useState("");

  const [prefs, setPrefs] = useState(() => {
    const serverPrefs =
      user?.preferences && typeof user.preferences === "object"
        ? user.preferences
        : null;
    try {
      const saved =
        serverPrefs || JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
      return {
        defaultBranch: saved?.defaultBranch || "main",
        compactDiffs: Boolean(saved?.compactDiffs),
        reducedMotion: Boolean(saved?.reducedMotion),
        notifyReviews: saved?.notifyReviews ?? true,
        notifySecurity: saved?.notifySecurity ?? true,
        notifyDigest: Boolean(saved?.notifyDigest),
      };
    } catch {
      return {
        defaultBranch: "main",
        compactDiffs: false,
        reducedMotion: false,
        notifyReviews: true,
        notifySecurity: true,
        notifyDigest: false,
      };
    }
  });
  const [prefsSaved, setPrefsSaved] = useState(false);

  const loadingTokens = section === "tokens" && !tokensState.loaded;
  const tokens = tokensState.tokens;
  const tokenError = tokenActionError || tokensState.error;

  useEffect(() => {
    if (section !== "tokens" || tokensState.loaded) return;
    let active = true;

    tokenApi
      .list()
      .then((res) => {
        if (!active) return;
        setTokensState({
          loaded: true,
          tokens: res.data?.tokens ?? [],
          error: "",
        });
      })
      .catch((err) => {
        if (!active) return;
        setTokensState({
          loaded: true,
          tokens: [],
          error:
            err.response?.data?.error || "Failed to load access tokens.",
        });
      });

    return () => {
      active = false;
    };
  }, [section, tokensState.loaded]);

  const handleCopy = (value, key) => {
    navigator.clipboard?.writeText(value);
    setCopiedId(key);
    setTimeout(() => setCopiedId(""), 1800);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSaved(false);
    setProfileError("");
    try {
      const { data } = await authApi.updateProfile(profile);
      onUserUpdate?.(data.user);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 2500);
    } catch (err) {
      setProfileError(
        err.response?.data?.error || "Failed to update profile."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSave3DAvatar = async (avatarDataUri) => {
    setProfile((prev) => ({ ...prev, avatarUrl: avatarDataUri }));
    setPickerOpen(false);
    try {
      const { data } = await authApi.updateProfile({
        ...profile,
        avatarUrl: avatarDataUri,
      });
      if (data?.user) onUserUpdate?.(data.user);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 2500);
    } catch {
      onUserUpdate?.({ ...user, ...profile, avatarUrl: avatarDataUri });
    }
  };

  const handleCreateToken = async (e) => {
    e.preventDefault();
    const trimmed = tokenName.trim();
    if (!trimmed) return;
    setCreatingToken(true);
    setTokenActionError("");
    setNewRawToken("");
    try {
      const { data } = await tokenApi.create({
        name: trimmed,
        scopes: tokenScopes.length > 0 ? tokenScopes : ["repo:read"],
        expiresInDays: tokenExpiry === "never" ? null : Number(tokenExpiry),
      });
      const revealed =
        data?.plainToken || data?.rawToken || data?.token?.rawToken || "";
      if (revealed) {
        setNewRawToken(revealed);
      }
      if (data?.token) {
        setTokensState((prev) => ({
          ...prev,
          loaded: true,
          tokens: [data.token, ...prev.tokens],
        }));
      } else {
        const refreshed = await tokenApi.list();
        setTokensState({
          loaded: true,
          tokens: refreshed.data?.tokens ?? [],
          error: "",
        });
      }
      setTokenName("");
    } catch (err) {
      setTokenActionError(
        err.response?.data?.error || "Failed to create access token."
      );
    } finally {
      setCreatingToken(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    setTokenActionError("");
    try {
      await tokenApi.revoke(revokeTarget.id);
      setTokensState((prev) => ({
        ...prev,
        tokens: prev.tokens.filter((t) => t.id !== revokeTarget.id),
      }));
      setRevokeTarget(null);
    } catch (err) {
      setTokenActionError(
        err.response?.data?.error || "Failed to revoke token."
      );
    } finally {
      setRevoking(false);
    }
  };

  const handleSavePrefs = async (e) => {
    e.preventDefault();
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    try {
      const { data } = await authApi.updatePreferences(prefs);
      if (data?.user) onUserUpdate?.(data.user);
    } catch {
      // keep local copy if offline
    }
    setPrefsSaved(true);
    setTimeout(() => setPrefsSaved(false), 2200);
  };

  const handleSendVerification = async () => {
    setVerifyBusy(true);
    setVerifyError("");
    setVerifyNotice("");
    setVerifyPreviewUrl("");
    try {
      const { data } = await authApi.sendVerificationEmail();
      setVerifyNotice(data?.message || "Verification email sent.");
      if (data?.devPreviewUrl) setVerifyPreviewUrl(data.devPreviewUrl);
    } catch (err) {
      setVerifyError(
        err.response?.data?.error || "Failed to send verification email."
      );
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleSetupTwoFactor = async () => {
    setTwoFaBusy(true);
    setTwoFaError("");
    setTwoFaNotice("");
    try {
      const { data } = await authApi.setupTwoFactor();
      setTwoFaSetup(data);
    } catch (err) {
      setTwoFaError(err.response?.data?.error || "Failed to start 2FA setup.");
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleEnableTwoFactor = async (e) => {
    e.preventDefault();
    setTwoFaBusy(true);
    setTwoFaError("");
    setTwoFaNotice("");
    try {
      const { data } = await authApi.enableTwoFactor(twoFaCode.trim());
      if (data?.user) onUserUpdate?.(data.user);
      setBackupCodes(data?.backupCodes ?? []);
      setTwoFaSetup(null);
      setTwoFaCode("");
      setTwoFaNotice("Two-factor authentication is now enabled.");
    } catch (err) {
      setTwoFaError(err.response?.data?.error || "Invalid verification code.");
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleDisableTwoFactor = async (e) => {
    e.preventDefault();
    setTwoFaBusy(true);
    setTwoFaError("");
    setTwoFaNotice("");
    try {
      const { data } = await authApi.disableTwoFactor({
        code: twoFaDisableCode.trim() || undefined,
        password: twoFaDisablePassword || undefined,
      });
      if (data?.user) onUserUpdate?.(data.user);
      setTwoFaDisableCode("");
      setTwoFaDisablePassword("");
      setBackupCodes([]);
      setTwoFaNotice("Two-factor authentication disabled.");
    } catch (err) {
      setTwoFaError(err.response?.data?.error || "Failed to disable 2FA.");
    } finally {
      setTwoFaBusy(false);
    }
  };

  const toggleTokenScope = (scope) => {
    setTokenScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleSignOut = async () => {
    try {
      await authApi.logout();
    } finally {
      onLogout?.();
      navigate("/login", { replace: true });
    }
  };

  const initials = (profile.displayName || user?.username || "VH")
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  const serverOrigin = import.meta.env.VITE_API_URL || window.location.origin;
  const cliScript = `vh login vh_your_generated_token ${serverOrigin}\nvh init\nvh track README.md\nvh commit -m "Initial commit"\nvh push ${user?.username || "owner"}/your-repo`;

  const handleDownloadCliEnv = () => {
    const blob = new Blob([cliScript], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "versionhub-cli-setup.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-white">Settings</h1>
        <p className="mt-1 text-xs text-slate-400">
          Manage your public profile, 3D avatar, appearance, notifications, security, and CLI tokens.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="glass-panel h-fit space-y-1 rounded-2xl p-2">
          {SECTIONS.map(({ id, label, icon: Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSection(id);
                  if (id === "tokens") navigate("/tokens", { replace: true });
                  if (id === "profile") navigate("/settings", { replace: true });
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                  active
                    ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm"
                    : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-100"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </aside>

        <section className="min-w-0">
          {section === "profile" && (
            <form
              onSubmit={handleSaveProfile}
              className="glass-panel space-y-5 rounded-3xl p-6"
            >
              <div className="border-b border-slate-800/80 pb-4">
                <h2 className="text-base font-bold text-white">Public profile</h2>
                <p className="text-xs text-slate-400">
                  Shown on your profile page, commits, and repository reviews.
                </p>
              </div>

              {profileError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{profileError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4">
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.displayName || user?.username}
                    className="h-16 w-16 rounded-2xl border-2 border-slate-700 object-cover shadow-md"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-sky-500 text-xl font-bold text-white shadow-md">
                    {initials}
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPickerOpen(true)}
                      className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <Box className="h-3.5 w-3.5" />
                      Choose 3D Avatar
                    </button>
                    <span className="text-[11px] text-slate-400">
                      or paste an image URL below
                    </span>
                  </div>
                  <input
                    type="url"
                    value={profile.avatarUrl}
                    onChange={(e) =>
                      setProfile({ ...profile, avatarUrl: e.target.value })
                    }
                    placeholder="https://..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-300">
                  Display name
                  <input
                    type="text"
                    value={profile.displayName}
                    onChange={(e) =>
                      setProfile({ ...profile, displayName: e.target.value })
                    }
                    placeholder="Your name"
                    className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-normal text-slate-100 outline-none focus:border-violet-500"
                  />
                </label>

                <label className="text-xs font-semibold text-slate-300">
                  Location
                  <input
                    type="text"
                    value={profile.location}
                    onChange={(e) =>
                      setProfile({ ...profile, location: e.target.value })
                    }
                    placeholder="City, Country"
                    className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-normal text-slate-100 outline-none focus:border-violet-500"
                  />
                </label>

                <label className="text-xs font-semibold text-slate-300 sm:col-span-2">
                  Website / Portfolio
                  <input
                    type="text"
                    value={profile.website}
                    onChange={(e) =>
                      setProfile({ ...profile, website: e.target.value })
                    }
                    placeholder="https://your-site.com"
                    className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-normal text-slate-100 outline-none focus:border-violet-500"
                  />
                </label>

                <label className="text-xs font-semibold text-slate-300 sm:col-span-2">
                  Bio
                  <textarea
                    rows={3}
                    value={profile.bio}
                    onChange={(e) =>
                      setProfile({ ...profile, bio: e.target.value })
                    }
                    placeholder="Tell developers what you're building..."
                    className="mt-1.5 w-full resize-none rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-normal text-slate-100 outline-none focus:border-violet-500"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between pt-2">
                {profileSaved ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                    <Check className="h-3.5 w-3.5" /> Profile updated.
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-600/25 transition hover:brightness-110 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingProfile ? "Saving..." : "Update profile"}
                </button>
              </div>
            </form>
          )}

          {section === "account" && (
            <div className="space-y-5">
              <div className="glass-panel space-y-5 rounded-3xl p-6">
                <div className="border-b border-slate-800/80 pb-4">
                  <h2 className="text-base font-bold text-white">Account details</h2>
                  <p className="text-xs text-slate-400">
                    Core identity attributes linked to your VersionHub session.
                  </p>
                </div>

                <dl className="grid gap-4 text-xs sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                    <dt className="font-semibold uppercase tracking-wider text-slate-500">
                      Username
                    </dt>
                    <dd className="mt-1 font-mono text-sm font-semibold text-white">
                      @{user?.username}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                    <dt className="font-semibold uppercase tracking-wider text-slate-500">
                      Email
                    </dt>
                    <dd className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-200">
                      <span>{user?.email}</span>
                      {user?.emailVerifiedAt ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <MailCheck className="h-3 w-3" /> Verified
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={verifyBusy}
                          onClick={handleSendVerification}
                          className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
                        >
                          {verifyBusy ? "Sending..." : "Verify email"}
                        </button>
                      )}
                    </dd>
                  </div>
                  {(verifyNotice || verifyError || verifyPreviewUrl) && (
                    <div className="sm:col-span-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs">
                      {verifyError && <p className="text-rose-300">{verifyError}</p>}
                      {verifyNotice && <p className="text-emerald-300">{verifyNotice}</p>}
                      {verifyPreviewUrl && (
                        <a
                          href={verifyPreviewUrl}
                          className="mt-1 inline-block font-mono text-[11px] text-sky-400 underline break-all"
                        >
                          Open dev verification link: {verifyPreviewUrl}
                        </a>
                      )}
                    </div>
                  )}
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                    <dt className="font-semibold uppercase tracking-wider text-slate-500">
                      Joined
                    </dt>
                    <dd className="mt-1 text-sm text-slate-200">
                      {user?.createdAt
                        ? new Date(user.createdAt).toLocaleDateString()
                        : "—"}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                    <dt className="font-semibold uppercase tracking-wider text-slate-500">
                      Account ID
                    </dt>
                    <dd className="mt-1 truncate font-mono text-[11px] text-slate-400">
                      {user?.id || "—"}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-3xl border-rose-500/30 p-6">
                <div>
                  <h3 className="text-sm font-bold text-rose-400">Active session</h3>
                  <p className="text-xs text-slate-400">
                    Sign out and clear the{" "}
                    <code className="font-mono text-slate-300">vh_session</code> cookie on this browser.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>
            </div>
          )}

          {section === "appearance" && (
            <form
              onSubmit={handleSavePrefs}
              className="glass-panel space-y-5 rounded-3xl p-6"
            >
              <div className="border-b border-slate-800/80 pb-4">
                <h2 className="text-base font-bold text-white">Appearance</h2>
                <p className="text-xs text-slate-400">
                  Stored locally in your browser for VersionHub workspace ergonomics.
                </p>
              </div>

              <label className="block max-w-xs text-xs font-semibold text-slate-300">
                Preferred default branch label
                <input
                  type="text"
                  value={prefs.defaultBranch}
                  onChange={(e) =>
                    setPrefs({ ...prefs, defaultBranch: e.target.value })
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-violet-500"
                />
              </label>

              <div className="space-y-3 text-xs text-slate-300">
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={prefs.compactDiffs}
                    onChange={(e) =>
                      setPrefs({ ...prefs, compactDiffs: e.target.checked })
                    }
                    className="rounded border-slate-600 bg-slate-900 text-violet-600"
                  />
                  Use compact line spacing in commit and review diffs
                </label>
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={prefs.reducedMotion}
                    onChange={(e) =>
                      setPrefs({ ...prefs, reducedMotion: e.target.checked })
                    }
                    className="rounded border-slate-600 bg-slate-900 text-violet-600"
                  />
                  Reduce ambient orb and card transitions
                </label>
              </div>

              <div className="flex items-center justify-between pt-2">
                {prefsSaved ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                    <Check className="h-3.5 w-3.5" /> Preferences saved locally.
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save appearance
                </button>
              </div>
            </form>
          )}

          {section === "notifications" && (
            <form
              onSubmit={handleSavePrefs}
              className="glass-panel space-y-5 rounded-3xl p-6"
            >
              <div className="border-b border-slate-800/80 pb-4">
                <h2 className="text-base font-bold text-white">Notifications</h2>
                <p className="text-xs text-slate-400">
                  Control which workspace alerts appear in your notification tray (saved locally).
                </p>
              </div>

              <div className="space-y-3 text-xs text-slate-300">
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={prefs.notifyReviews}
                    onChange={(e) =>
                      setPrefs({ ...prefs, notifyReviews: e.target.checked })
                    }
                    className="rounded border-slate-600 bg-slate-900 text-violet-600"
                  />
                  Pull request comments and merge status updates
                </label>
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={prefs.notifySecurity}
                    onChange={(e) =>
                      setPrefs({ ...prefs, notifySecurity: e.target.checked })
                    }
                    className="rounded border-slate-600 bg-slate-900 text-violet-600"
                  />
                  SHA-256 integrity alerts and new PAT creation notices
                </label>
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={prefs.notifyDigest}
                    onChange={(e) =>
                      setPrefs({ ...prefs, notifyDigest: e.target.checked })
                    }
                    className="rounded border-slate-600 bg-slate-900 text-violet-600"
                  />
                  Weekly repository activity summary
                </label>
              </div>

              <div className="flex items-center justify-between pt-2">
                {prefsSaved ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                    <Check className="h-3.5 w-3.5" /> Notification settings saved.
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save preferences
                </button>
              </div>
            </form>
          )}

          {section === "security" && (
            <div className="glass-panel space-y-5 rounded-3xl p-6">
              <div className="border-b border-slate-800/80 pb-4">
                <h2 className="text-base font-bold text-white">Security</h2>
                <p className="text-xs text-slate-400">
                  Manage session security, email verification, and TOTP two-factor authentication.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-xs">
                <p className="font-semibold text-slate-100">Session Cookie</p>
                <p className="mt-1 text-slate-400">
                  Authenticated via <code className="font-mono text-violet-300">httpOnly</code> JWT cookie (<code className="font-mono">vh_session</code>).
                </p>
              </div>

              {/* Real Email Verification status */}
              <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-100">Email verification</p>
                    <p className="mt-0.5 text-slate-400">
                      {user?.emailVerifiedAt
                        ? `Verified on ${new Date(user.emailVerifiedAt).toLocaleDateString()}`
                        : "Verify your email to secure password recovery."}
                    </p>
                  </div>
                  {user?.emailVerifiedAt ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-semibold text-emerald-300">
                      <MailCheck className="h-3.5 w-3.5" /> Verified
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={verifyBusy}
                      onClick={handleSendVerification}
                      className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
                    >
                      {verifyBusy ? "Sending..." : "Send verification email"}
                    </button>
                  )}
                </div>
                {verifyError && <p className="text-rose-300">{verifyError}</p>}
                {verifyNotice && <p className="text-emerald-300">{verifyNotice}</p>}
                {verifyPreviewUrl && (
                  <a
                    href={verifyPreviewUrl}
                    className="block font-mono text-[11px] text-sky-400 underline break-all"
                  >
                    Dev verification link: {verifyPreviewUrl}
                  </a>
                )}
              </div>

              {/* Real TOTP Two-Factor Authentication */}
              <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-1.5 font-semibold text-slate-100">
                      <ShieldCheck className="h-4 w-4 text-violet-400" />
                      Two-Factor Authentication (TOTP)
                    </p>
                    <p className="mt-0.5 text-slate-400">
                      Protect sign-ins with an authenticator app (Google Authenticator, 1Password, Authy) and backup codes.
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${
                      user?.twoFactorEnabled
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-slate-700 bg-slate-800 text-slate-300"
                    }`}
                  >
                    {user?.twoFactorEnabled ? "Enabled" : "Disabled"}
                  </span>
                </div>

                {twoFaError && (
                  <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-300">
                    {twoFaError}
                  </p>
                )}
                {twoFaNotice && (
                  <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-300">
                    {twoFaNotice}
                  </p>
                )}

                {backupCodes.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                    <p className="font-semibold text-amber-300">
                      Save your one-time recovery backup codes now:
                    </p>
                    <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] text-slate-100 sm:grid-cols-4">
                      {backupCodes.map((code) => (
                        <code
                          key={code}
                          className="rounded border border-amber-500/20 bg-slate-950 px-2 py-1 text-center"
                        >
                          {code}
                        </code>
                      ))}
                    </div>
                  </div>
                )}

                {!user?.twoFactorEnabled ? (
                  twoFaSetup ? (
                    <form onSubmit={handleEnableTwoFactor} className="space-y-3 border-t border-slate-800 pt-3">
                      <div className="flex flex-wrap items-center gap-4">
                        {twoFaSetup.qrDataUrl && (
                          <img
                            src={twoFaSetup.qrDataUrl}
                            alt="2FA QR Code"
                            className="h-36 w-36 rounded-xl border border-slate-700 bg-white p-1.5"
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-2">
                          <p className="text-slate-300">
                            Scan this QR code in your authenticator app or enter the secret manually:
                          </p>
                          <code className="block break-all rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-[11px] text-violet-300">
                            {twoFaSetup.secret}
                          </code>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          required
                          value={twoFaCode}
                          onChange={(e) => setTwoFaCode(e.target.value)}
                          placeholder="6-digit code"
                          maxLength={8}
                          className="w-40 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-violet-500"
                        />
                        <button
                          type="submit"
                          disabled={twoFaBusy}
                          className="rounded-xl bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500 disabled:opacity-60"
                        >
                          {twoFaBusy ? "Verifying..." : "Verify & Enable"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTwoFaSetup(null);
                            setTwoFaCode("");
                          }}
                          className="px-3 py-2 text-slate-400 hover:text-slate-200"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      disabled={twoFaBusy}
                      onClick={handleSetupTwoFactor}
                      className="btn-light rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
                    >
                      {twoFaBusy ? "Preparing..." : "Set up TOTP 2FA"}
                    </button>
                  )
                ) : (
                  <form onSubmit={handleDisableTwoFactor} className="space-y-3 border-t border-slate-800 pt-3">
                    <p className="text-slate-400">
                      To disable 2FA, confirm with your authenticator / backup code or your account password.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={twoFaDisableCode}
                        onChange={(e) => setTwoFaDisableCode(e.target.value)}
                        placeholder="6-digit or backup code"
                        className="w-48 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-violet-500"
                      />
                      <input
                        type="password"
                        value={twoFaDisablePassword}
                        onChange={(e) => setTwoFaDisablePassword(e.target.value)}
                        placeholder="Or password"
                        className="w-48 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none focus:border-violet-500"
                      />
                      <button
                        type="submit"
                        disabled={twoFaBusy || (!twoFaDisableCode && !twoFaDisablePassword)}
                        className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                      >
                        {twoFaBusy ? "Disabling..." : "Disable 2FA"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}

          {section === "tokens" && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateToken}
                className="glass-panel space-y-4 rounded-3xl p-6"
              >
                <div className="border-b border-slate-800/80 pb-4">
                  <h2 className="text-base font-bold text-white">
                    Personal access tokens
                  </h2>
                  <p className="text-xs text-slate-400">
                    Use these tokens with{" "}
                    <code className="font-mono text-violet-300">vh login &lt;token&gt;</code>{" "}
                    when pushing or pulling from the CLI.
                  </p>
                </div>

                {tokenError && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{tokenError}</span>
                  </div>
                )}

                {newRawToken && (
                  <div className="space-y-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                      <AlertTriangle className="h-4 w-4" />
                      Copy your new token now — it won&apos;t be shown again.
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 overflow-x-auto rounded-lg border border-amber-500/30 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100">
                        {newRawToken}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(newRawToken, "new-token")}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-amber-500"
                      >
                        {copiedId === "new-token" ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === "new-token" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      required
                      value={tokenName}
                      onChange={(e) => setTokenName(e.target.value)}
                      placeholder="Token label (e.g., Windows Laptop CLI)"
                      className="min-w-[220px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-violet-500"
                    />
                    <select
                      aria-label="Token expiration"
                      value={tokenExpiry}
                      onChange={(e) => setTokenExpiry(e.target.value)}
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 outline-none focus:border-violet-500"
                    >
                      <option value="7" className="bg-slate-900">Expires in 7 days</option>
                      <option value="30" className="bg-slate-900">Expires in 30 days</option>
                      <option value="90" className="bg-slate-900">Expires in 90 days</option>
                      <option value="365" className="bg-slate-900">Expires in 1 year</option>
                      <option value="never" className="bg-slate-900">No expiration</option>
                    </select>
                    <button
                      type="submit"
                      disabled={creatingToken}
                      className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-600/25 transition hover:brightness-110 disabled:opacity-60"
                    >
                      <Plus className="h-4 w-4" />
                      {creatingToken ? "Generating..." : "Generate token"}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                    <span className="font-semibold text-slate-400">Scopes:</span>
                    {["repo:read", "repo:write", "admin:org", "workflow"].map((scope) => (
                      <label key={scope} className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11px]">
                        <input
                          type="checkbox"
                          checked={tokenScopes.includes(scope)}
                          onChange={() => toggleTokenScope(scope)}
                          className="rounded border-slate-600 bg-slate-900 text-violet-600"
                        />
                        {scope}
                      </label>
                    ))}
                  </div>
                </div>
              </form>

              <div className="glass-panel space-y-3 rounded-3xl p-6">
                <h3 className="text-sm font-bold text-white">Active tokens</h3>
                {loadingTokens ? (
                  <p className="text-xs text-slate-400">Loading tokens...</p>
                ) : tokens.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-700/80 bg-slate-900/40 p-6 text-center text-xs text-slate-400">
                    No personal access tokens created yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-800/80">
                    {tokens.map((t) => (
                      <li
                        key={t.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs font-semibold text-slate-100">
                              {t.name}
                            </p>
                            {t.prefix && (
                              <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-violet-300">
                                {t.prefix}...
                              </code>
                            )}
                            {(t.scopes || []).map((scope) => (
                              <span
                                key={scope}
                                className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[9px] text-sky-300"
                              >
                                {scope}
                              </span>
                            ))}
                          </div>
                          <p className="text-[11px] text-slate-400">
                            Created{" "}
                            {t.createdAt
                              ? new Date(t.createdAt).toLocaleDateString()
                              : "—"}
                            {" · "}
                            {t.expiresAt
                              ? `Expires ${new Date(t.expiresAt).toLocaleDateString()}`
                              : "No expiration"}
                            {" · "}
                            {t.lastUsedAt
                              ? `Last used ${new Date(
                                  t.lastUsedAt
                                ).toLocaleDateString()}`
                              : "Never used"}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setRevokeTarget(t)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Revoke
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {section === "cli" && (
            <div className="glass-panel space-y-4 rounded-3xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
                <div>
                  <h2 className="text-base font-bold text-white">
                    CLI authentication
                  </h2>
                  <p className="text-xs text-slate-400">
                    Save your Personal Access Token and push with the{" "}
                    <code className="font-mono text-violet-300">vh</code> CLI.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadCliEnv}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-violet-500/50 hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download snippet
                </button>
              </div>

              <div className="relative">
                <pre className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#060911] p-4 font-mono text-xs leading-relaxed text-slate-200">
                  {cliScript}
                </pre>
                <button
                  type="button"
                  onClick={() => handleCopy(cliScript, "cli-snippet")}
                  className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[10px] font-medium text-slate-200 transition hover:bg-slate-700"
                >
                  {copiedId === "cli-snippet" ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedId === "cli-snippet" ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      <Avatar3DPicker
        isOpen={pickerOpen}
        currentAvatarUrl={profile.avatarUrl}
        username={user?.username || "developer"}
        onClose={() => setPickerOpen(false)}
        onSave={handleSave3DAvatar}
        saving={savingProfile}
      />

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        danger
        loading={revoking}
        title={`Revoke "${revokeTarget?.name}"?`}
        description="Any CLI or script using this token will immediately lose access."
        confirmLabel="Revoke token"
        onCancel={() => setRevokeTarget(null)}
        onConfirm={handleConfirmRevoke}
      />
    </div>
  );
}
