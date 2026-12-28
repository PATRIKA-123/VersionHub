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
} from "lucide-react";
import { authApi, tokenApi } from "../lib/api";

const SECTIONS = [
  { id: "profile", label: "Public profile", icon: User },
  { id: "account", label: "Account", icon: Shield },
  { id: "tokens", label: "Developer tokens", icon: KeyRound },
  { id: "cli", label: "CLI setup", icon: Terminal },
  { id: "preferences", label: "Preferences", icon: SlidersHorizontal },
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

  // Profile form state (component is keyed by user?.id & tab in App.jsx)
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

  // Tokens state
  const [tokensState, setTokensState] = useState({
    loaded: false,
    tokens: [],
    error: "",
  });
  const [tokenName, setTokenName] = useState("");
  const [creatingToken, setCreatingToken] = useState(false);
  const [newRawToken, setNewRawToken] = useState("");
  const [tokenActionError, setTokenActionError] = useState("");
  const [copiedId, setCopiedId] = useState("");

  const [prefs, setPrefs] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
      return {
        defaultBranch: saved?.defaultBranch || "main",
        compactDiffs: Boolean(saved?.compactDiffs),
        showEmailOnProfile: Boolean(saved?.showEmailOnProfile),
      };
    } catch {
      return {
        defaultBranch: "main",
        compactDiffs: false,
        showEmailOnProfile: false,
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

  const handleCreateToken = async (e) => {
    e.preventDefault();
    const trimmed = tokenName.trim();
    if (!trimmed) return;
    setCreatingToken(true);
    setTokenActionError("");
    setNewRawToken("");
    try {
      const { data } = await tokenApi.create(trimmed);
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

  const handleRevokeToken = async (id) => {
    const confirmed = window.confirm(
      "Revoke this token? Any CLI using it will lose access."
    );
    if (!confirmed) return;
    setTokenActionError("");
    try {
      await tokenApi.revoke(id);
      setTokensState((prev) => ({
        ...prev,
        tokens: prev.tokens.filter((t) => t.id !== id),
      }));
    } catch (err) {
      setTokenActionError(
        err.response?.data?.error || "Failed to revoke token."
      );
    }
  };

  const handleSavePrefs = (e) => {
    e.preventDefault();
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    setPrefsSaved(true);
    setTimeout(() => setPrefsSaved(false), 2200);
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
        <h1 className="text-xl font-bold tracking-tight text-slate-900">
          Settings
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Manage your public profile, account details, developer access tokens,
          and CLI setup.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="h-fit space-y-1 rounded-2xl border border-white/80 bg-white/75 p-2 shadow-sm backdrop-blur-xl">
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
                    ? "bg-violet-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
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
              className="space-y-5 rounded-3xl border border-white/80 bg-white/75 p-6 shadow-sm backdrop-blur-xl"
            >
              <div className="border-b border-slate-200/70 pb-4">
                <h2 className="text-base font-bold text-slate-900">
                  Public profile
                </h2>
                <p className="text-xs text-slate-500">
                  Shown on your profile page, commits, and repository reviews.
                </p>
              </div>

              {profileError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{profileError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4">
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.displayName || user?.username}
                    className="h-16 w-16 rounded-2xl border-2 border-white object-cover shadow-md"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-emerald-500 text-xl font-bold text-white shadow-md">
                    {initials}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Avatar URL
                  </label>
                  <input
                    type="url"
                    value={profile.avatarUrl}
                    onChange={(e) =>
                      setProfile({ ...profile, avatarUrl: e.target.value })
                    }
                    placeholder="https://..."
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  Display name
                  <input
                    type="text"
                    value={profile.displayName}
                    onChange={(e) =>
                      setProfile({ ...profile, displayName: e.target.value })
                    }
                    placeholder="Your name"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900 outline-none focus:border-violet-500"
                  />
                </label>

                <label className="text-xs font-semibold text-slate-700">
                  Location
                  <input
                    type="text"
                    value={profile.location}
                    onChange={(e) =>
                      setProfile({ ...profile, location: e.target.value })
                    }
                    placeholder="City, Country"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900 outline-none focus:border-violet-500"
                  />
                </label>

                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Website / Portfolio
                  <input
                    type="text"
                    value={profile.website}
                    onChange={(e) =>
                      setProfile({ ...profile, website: e.target.value })
                    }
                    placeholder="https://your-site.com"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900 outline-none focus:border-violet-500"
                  />
                </label>

                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Bio
                  <textarea
                    rows={3}
                    value={profile.bio}
                    onChange={(e) =>
                      setProfile({ ...profile, bio: e.target.value })
                    }
                    placeholder="Tell developers what you're building..."
                    className="mt-1.5 w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900 outline-none focus:border-violet-500"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between pt-2">
                {profileSaved ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <Check className="h-3.5 w-3.5" /> Profile updated.
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-500/25 transition hover:bg-violet-500 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingProfile ? "Saving..." : "Update profile"}
                </button>
              </div>
            </form>
          )}

          {section === "account" && (
            <div className="space-y-5">
              <div className="space-y-5 rounded-3xl border border-white/80 bg-white/75 p-6 shadow-sm backdrop-blur-xl">
                <div className="border-b border-slate-200/70 pb-4">
                  <h2 className="text-base font-bold text-slate-900">
                    Account details
                  </h2>
                  <p className="text-xs text-slate-500">
                    Core identity attributes linked to your VersionHub session.
                  </p>
                </div>

                <dl className="grid gap-4 text-xs sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5">
                    <dt className="font-semibold uppercase tracking-wider text-slate-400">
                      Username
                    </dt>
                    <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                      @{user?.username}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5">
                    <dt className="font-semibold uppercase tracking-wider text-slate-400">
                      Email
                    </dt>
                    <dd className="mt-1 text-sm text-slate-900">
                      {user?.email}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5">
                    <dt className="font-semibold uppercase tracking-wider text-slate-400">
                      Joined
                    </dt>
                    <dd className="mt-1 text-sm text-slate-900">
                      {user?.createdAt
                        ? new Date(user.createdAt).toLocaleDateString()
                        : "—"}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5">
                    <dt className="font-semibold uppercase tracking-wider text-slate-400">
                      Account ID
                    </dt>
                    <dd className="mt-1 truncate font-mono text-[11px] text-slate-600">
                      {user?.id || "—"}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-rose-200 bg-white/75 p-6 shadow-sm backdrop-blur-xl">
                <div>
                  <h3 className="text-sm font-bold text-rose-700">
                    Active session
                  </h3>
                  <p className="text-xs text-slate-500">
                    Sign out and clear the{" "}
                    <code className="font-mono">vh_session</code> cookie on this
                    browser.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>
            </div>
          )}

          {section === "tokens" && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateToken}
                className="space-y-4 rounded-3xl border border-white/80 bg-white/75 p-6 shadow-sm backdrop-blur-xl"
              >
                <div className="border-b border-slate-200/70 pb-4">
                  <h2 className="text-base font-bold text-slate-900">
                    Personal access tokens
                  </h2>
                  <p className="text-xs text-slate-500">
                    Use these tokens with{" "}
                    <code className="font-mono">vh login &lt;token&gt;</code>{" "}
                    when pushing or pulling from the CLI.
                  </p>
                </div>

                {tokenError && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{tokenError}</span>
                  </div>
                )}

                {newRawToken && (
                  <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                      <AlertTriangle className="h-4 w-4" />
                      Copy your new token now — it won&apos;t be shown again.
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 overflow-x-auto rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-xs text-slate-900">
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

                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    required
                    value={tokenName}
                    onChange={(e) => setTokenName(e.target.value)}
                    placeholder="Token label (e.g., Windows Laptop CLI)"
                    className="min-w-[220px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-violet-500"
                  />
                  <button
                    type="submit"
                    disabled={creatingToken}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-500/25 transition hover:bg-violet-500 disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    {creatingToken ? "Generating..." : "Generate token"}
                  </button>
                </div>
              </form>

              <div className="space-y-3 rounded-3xl border border-white/80 bg-white/75 p-6 shadow-sm backdrop-blur-xl">
                <h3 className="text-sm font-bold text-slate-900">
                  Active tokens
                </h3>
                {loadingTokens ? (
                  <p className="text-xs text-slate-500">Loading tokens...</p>
                ) : tokens.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
                    No personal access tokens created yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200/70">
                    {tokens.map((t) => (
                      <li
                        key={t.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div>
                          <p className="text-xs font-semibold text-slate-900">
                            {t.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Created{" "}
                            {t.createdAt
                              ? new Date(t.createdAt).toLocaleDateString()
                              : "—"}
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
                          onClick={() => handleRevokeToken(t.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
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
            <div className="space-y-4 rounded-3xl border border-white/80 bg-white/75 p-6 shadow-sm backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    CLI authentication
                  </h2>
                  <p className="text-xs text-slate-500">
                    Save your Personal Access Token and push with the{" "}
                    <code className="font-mono">vh</code> CLI.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadCliEnv}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-violet-300 hover:text-violet-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download snippet
                </button>
              </div>

              <div className="relative">
                <pre className="overflow-x-auto rounded-2xl bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-200">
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

          {section === "preferences" && (
            <form
              onSubmit={handleSavePrefs}
              className="space-y-5 rounded-3xl border border-white/80 bg-white/75 p-6 shadow-sm backdrop-blur-xl"
            >
              <div className="border-b border-slate-200/70 pb-4">
                <h2 className="text-base font-bold text-slate-900">
                  Workspace preferences
                </h2>
                <p className="text-xs text-slate-500">
                  Stored locally in your browser for VersionHub UI ergonomics.
                </p>
              </div>

              <label className="block max-w-xs text-xs font-semibold text-slate-700">
                Preferred default branch label
                <input
                  type="text"
                  value={prefs.defaultBranch}
                  onChange={(e) =>
                    setPrefs({ ...prefs, defaultBranch: e.target.value })
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-violet-500"
                />
              </label>

              <div className="space-y-3">
                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={prefs.compactDiffs}
                    onChange={(e) =>
                      setPrefs({ ...prefs, compactDiffs: e.target.checked })
                    }
                    className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                  />
                  Use compact line spacing in commit and review diffs
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={prefs.showEmailOnProfile}
                    onChange={(e) =>
                      setPrefs({
                        ...prefs,
                        showEmailOnProfile: e.target.checked,
                      })
                    }
                    className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                  />
                  Display my account email badge on my profile header
                </label>
              </div>

              <div className="flex items-center justify-between pt-2">
                {prefsSaved ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <Check className="h-3.5 w-3.5" /> Preferences saved locally.
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-500/25 transition hover:bg-violet-500"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save preferences
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
