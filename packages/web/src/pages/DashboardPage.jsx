import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Plus,
  Lock,
  Globe,
  FolderGit2,
  X,
  MapPin,
  Link as LinkIcon,
  CalendarDays,
  BookOpen,
} from "lucide-react";
import { repoApi } from "../lib/api";

export default function DashboardPage({
  user = null,
  repositories: externalRepositories = null,
  loading: externalLoading = false,
  error: externalLoadError = "",
  onRepositoryCreated,
  openCreateModal = false,
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const wantsNewFromQuery = searchParams.get("new") === "1";

  const [repositories, setRepositories] = useState(externalRepositories ?? []);
  const [loading, setLoading] = useState(externalRepositories ? externalLoading : true);
  const [loadError, setLoadError] = useState(externalLoadError);

  const [showModal, setShowModal] = useState(openCreateModal || wantsNewFromQuery);
  const [form, setForm] = useState({ name: "", description: "", isPublic: false });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (openCreateModal || wantsNewFromQuery) {
      setShowModal(true);
    }
  }, [openCreateModal, wantsNewFromQuery]);

  useEffect(() => {
    if (Array.isArray(externalRepositories)) {
      setRepositories(externalRepositories);
      setLoading(externalLoading);
      setLoadError(externalLoadError);
      return;
    }

    let active = true;
    setLoading(true);
    setLoadError("");

    repoApi
      .list()
      .then((response) => {
        if (!active) return;
        setRepositories(response.data?.repos ?? response.data?.repositories ?? []);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err.response?.data?.error || "Failed to load repositories");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [externalRepositories, externalLoading, externalLoadError]);

  const closeModal = () => {
    setShowModal(false);
    setError("");
    if (wantsNewFromQuery) {
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError("");
    setCreating(true);
    try {
      const response = await repoApi.create(form);
      const created = response.data?.repo;
      if (created) {
        setRepositories((prev) => [created, ...prev]);
        onRepositoryCreated?.(created);
      }
      setForm({ name: "", description: "", isPublic: false });
      closeModal();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to create repository");
    } finally {
      setCreating(false);
    }
  };

  const displayName = user?.displayName || "User";
  const username = user?.username || "";
  const avatarUrl = user?.avatarUrl || "";
  const bio = user?.bio || "";
  const location = user?.location || "";
  const website = user?.website || "";
  const createdAt = user?.createdAt || "";
  const initials = (displayName || username)
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#F6F7FB] text-slate-800">
      {/* Moving Ambient Light Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-orb-slow absolute -top-24 -left-24 h-96 w-96 rounded-full bg-violet-400/20 blur-3xl" />
        <div className="animate-orb-slower absolute top-40 -right-24 h-[420px] w-[420px] rounded-full bg-sky-300/25 blur-3xl" />
        <div className="animate-orb-slow absolute bottom-10 left-1/3 h-80 w-80 rounded-full bg-emerald-300/20 blur-3xl" />
      </div>

      <main className="relative z-10 mx-auto max-w-6xl px-4 py-8">
        <div className="grid gap-8 md:grid-cols-[260px_minmax(0,1fr)]">
          {/* Left Profile Summary Card */}
          <aside className="h-fit rounded-3xl border border-white/80 bg-white/70 p-6 shadow-xl shadow-slate-900/[0.04] backdrop-blur-xl">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={username}
                className="mx-auto h-48 w-48 max-w-full rounded-3xl border-4 border-white bg-slate-100 object-cover shadow-lg shadow-violet-500/15"
              />
            ) : (
              <div className="mx-auto flex h-48 w-48 max-w-full items-center justify-center rounded-3xl border-4 border-white bg-gradient-to-br from-violet-500 via-fuchsia-500 to-sky-400 text-5xl font-bold text-white shadow-lg shadow-violet-500/20">
                {initials}
              </div>
            )}

            <div className="mt-5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                {displayName || username}
              </h1>
              {username && (
                <p className="font-mono text-sm text-violet-600">@{username}</p>
              )}
            </div>

            {bio && <p className="mt-3 text-xs leading-relaxed text-slate-600">{bio}</p>}

            <div className="mt-4 space-y-2 border-t border-slate-200/70 pt-4 text-xs text-slate-600">
              {location && (
                <div className="flex items-center gap-2">
                  <MapPin size={14} className="text-slate-400" />
                  {location}
                </div>
              )}
              {website && (
                <div className="flex items-center gap-2">
                  <LinkIcon size={14} className="text-slate-400" />
                  <a
                    href={/^https?:\/\//.test(website) ? website : `https://${website}`}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate text-violet-600 hover:underline"
                  >
                    {website}
                  </a>
                </div>
              )}
              {createdAt && (
                <div className="flex items-center gap-2">
                  <CalendarDays size={14} className="text-slate-400" />
                  Joined {new Date(createdAt).toLocaleDateString()}
                </div>
              )}
            </div>

            <Link
              to="/settings"
              className="btn-light mt-5 block w-full rounded-xl border border-slate-200/80 bg-white/80 py-2 text-center text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-white hover:border-violet-400 hover:text-violet-700"
            >
              Edit profile
            </Link>
          </aside>

          {/* Right Repositories Section */}
          <section className="space-y-5">
            <div className="flex items-center border-b border-slate-200/80">
              <div className="flex items-center gap-2 border-b-2 border-violet-600 px-3 py-3 text-sm font-semibold text-slate-900">
                <BookOpen size={16} className="text-violet-600" />
                Repositories
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">
                  {repositories.length}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Your repositories</h2>
                <p className="text-xs text-slate-500">Owned and collaborated repositories</p>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setShowModal(true)}
                className="btn-light flex cursor-pointer items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-500/25 transition hover:bg-violet-500"
              >
                <Plus size={15} />
                New
              </motion.button>
            </div>

            {loadError && (
              <p
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
              >
                {loadError}
              </p>
            )}

            {loading ? (
              <div className="rounded-2xl border border-white/80 bg-white/70 p-8 text-center text-sm text-slate-500 backdrop-blur-xl">
                Loading repositories...
              </div>
            ) : repositories.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-10 text-center backdrop-blur-xl">
                <FolderGit2 size={32} className="mx-auto mb-2 text-violet-500" />
                <p className="text-sm font-semibold text-slate-800">No repositories yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Create your first repository to start pushing code with the CLI.
                </p>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => setShowModal(true)}
                  className="btn-light mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-500/25 transition hover:bg-violet-500"
                >
                  <Plus size={14} /> New repository
                </motion.button>
              </div>
            ) : (
              <div className="grid gap-3">
                {repositories.map((repo, i) => {
                  const ownerName = repo.owner?.username || username;
                  return (
                    <motion.div
                      key={repo.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.04 }}
                    >
                      <Link
                        to={`/${ownerName}/${repo.slug}`}
                        className="group block rounded-2xl border border-white/80 bg-white/70 p-5 shadow-sm backdrop-blur-xl transition hover:border-violet-400 hover:bg-white/90 hover:shadow-md hover:shadow-violet-500/10"
                      >
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 text-violet-600">
                            <FolderGit2 size={18} />
                            <span className="font-mono text-sm font-semibold text-slate-900 group-hover:text-violet-700">
                              {ownerName}/{repo.slug}
                            </span>
                          </div>
                          <span
                            className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                              repo.isPublic
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {repo.isPublic ? <Globe size={10} /> : <Lock size={10} />}
                            {repo.isPublic ? "Public" : "Private"}
                          </span>
                        </div>

                        <p className="min-h-[2rem] text-xs text-slate-600">
                          {repo.description || "No description provided."}
                        </p>

                        <div className="mt-4 flex items-center justify-between border-t border-slate-200/70 pt-3 text-[11px] text-slate-500">
                          <span>Branch: {repo.defaultBranch || "main"}</span>
                          <span>
                            {repo.createdAt ? new Date(repo.createdAt).toLocaleDateString() : ""}
                          </span>
                        </div>
                      </Link>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Create Repository Glass Modal */}
        {showModal && (
          <div
            onClick={closeModal}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl border border-white/80 bg-white/90 p-6 shadow-2xl shadow-slate-900/15 backdrop-blur-xl"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Create Repository</h2>
                <button
                  type="button"
                  onClick={closeModal}
                  className="cursor-pointer rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleCreate} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Repository Name
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="my-awesome-app"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 transition"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Description
                  </label>
                  <input
                    type="text"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Optional short description"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 transition"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.isPublic}
                    onChange={(e) => setForm({ ...form, isPublic: e.target.checked })}
                    className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                  />
                  Make repository public
                </label>

                {error && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {error}
                  </p>
                )}

                <motion.button
                  type="submit"
                  disabled={creating}
                  whileTap={{ scale: 0.97 }}
                  className="btn-light w-full cursor-pointer rounded-xl bg-violet-600 py-2.5 text-sm font-semibold text-white shadow-md shadow-violet-500/25 transition hover:bg-violet-500 disabled:opacity-60"
                >
                  {creating ? "Creating..." : "Create repository"}
                </motion.button>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
