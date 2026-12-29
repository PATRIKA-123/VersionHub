import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import {
  Folder,
  FileCode2,
  GitBranch,
  GitCommit,
  ChevronRight,
  ArrowLeft,
  Copy,
  Check,
  Download,
  Plus,
  X,
  AlertCircle,
  Pencil,
  FilePlus2,
} from "lucide-react";
import { repoApi } from "../lib/api";

function normalizeEntries(rawTree) {
  const list = Array.isArray(rawTree)
    ? rawTree
    : rawTree?.entries ?? rawTree?.tree ?? rawTree?.files ?? [];

  return [...list].sort((a, b) => {
    const aIsDir = a.type === "tree" || a.type === "dir" || a.isDir;
    const bIsDir = b.type === "tree" || b.type === "dir" || b.isDir;
    if (aIsDir !== bIsDir) return aIsDir ? -1 : 1;
    return String(a.name || a.path || "").localeCompare(
      String(b.name || b.path || "")
    );
  });
}

function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatAuthorName(author, fallback) {
  if (!author) return fallback;
  if (typeof author === "string") return author;
  return author.displayName || author.username || author.name || fallback;
}

export default function RepoFilesPage() {
  const { owner = "", repo = "" } = useParams();
  const navigate = useNavigate();
  const outletContext = useOutletContext() || {};
  const {
    repository = null,
    branches = [],
    canWrite = false,
    cloneUrl = `${window.location.origin}/${owner}/${repo}.git`,
    pushTick = 0,
    refreshRepo,
  } = outletContext;

  const defaultBranch = repository?.defaultBranch || branches[0]?.name || "main";
  const [pickedBranch, setPickedBranch] = useState("");
  const selectedBranch =
    pickedBranch && branches.some((b) => b.name === pickedBranch)
      ? pickedBranch
      : defaultBranch;

  const [currentPath, setCurrentPath] = useState("");
  const [setupMode, setSetupMode] = useState("git"); // "git" | "vh"
  const [treeState, setTreeState] = useState({
    key: "",
    entries: [],
    latestCommit: null,
    error: "",
  });

  const [selectedFile, setSelectedFile] = useState(null);
  const [blobContent, setBlobContent] = useState("");
  const [loadingBlob, setLoadingBlob] = useState(false);
  const [blobError, setBlobError] = useState("");
  const [copiedBlob, setCopiedBlob] = useState(false);

  const [showBranchModal, setShowBranchModal] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [creatingBranch, setCreatingBranch] = useState(false);
  const [branchError, setBranchError] = useState("");

  const [showNewFileModal, setShowNewFileModal] = useState(false);
  const [newFilePath, setNewFilePath] = useState("");

  const fetchKey = `${owner}/${repo}:${selectedBranch}:${pushTick}`;
  const loadingTree = treeState.key !== fetchKey && treeState.key === "";
  const entries = useMemo(
    () => (treeState.key.startsWith(`${owner}/${repo}:${selectedBranch}:`) ? treeState.entries : []),
    [owner, repo, selectedBranch, treeState]
  );
  const latestCommit = treeState.key.startsWith(`${owner}/${repo}:${selectedBranch}:`)
    ? treeState.latestCommit
    : null;
  const error = blobError || (loadingTree ? "" : treeState.error);

  useEffect(() => {
    if (!owner || !repo || !selectedBranch) return;
    let active = true;

    Promise.allSettled([
      repoApi.tree(owner, repo, selectedBranch),
      repoApi.commits(owner, repo, selectedBranch),
    ]).then(([treeRes, commitsRes]) => {
      if (!active) return;

      let nextEntries = [];
      let nextError = "";
      if (treeRes.status === "fulfilled") {
        nextEntries = normalizeEntries(treeRes.value.data);
      } else {
        const status = treeRes.reason?.response?.status;
        if (status && status !== 404) {
          nextError =
            treeRes.reason?.response?.data?.error ||
            "Failed to load repository tree.";
        }
      }

      let nextLatest = null;
      if (commitsRes.status === "fulfilled") {
        const commits =
          commitsRes.value.data?.commits ??
          commitsRes.value.data?.history ??
          [];
        nextLatest = commits[0] || null;
      }

      setTreeState({
        key: fetchKey,
        entries: nextEntries,
        latestCommit: nextLatest,
        error: nextError,
      });
    });

    return () => {
      active = false;
    };
  }, [fetchKey, owner, repo, selectedBranch]);

  const visibleEntries = useMemo(() => {
    const prefix = currentPath ? `${currentPath.replace(/\/+$/, "")}/` : "";
    const grouped = new Map();

    for (const entry of entries) {
      const fullPath = String(entry.path || entry.name || "").replace(/^\/+/, "");
      if (!fullPath) continue;
      if (prefix && !fullPath.startsWith(prefix)) continue;

      const rest = fullPath.slice(prefix.length);
      if (!rest) continue;

      const parts = rest.split("/");
      const isNested = parts.length > 1;
      const name = parts[0];
      const isDir =
        isNested || entry.type === "tree" || entry.type === "dir" || entry.isDir;

      if (!grouped.has(name)) {
        grouped.set(name, {
          name,
          path: prefix ? `${prefix}${name}` : name,
          type: isDir ? "tree" : "blob",
          hash: entry.hash || entry.oid || entry.sha || "",
          size: entry.size,
        });
      }
    }

    return Array.from(grouped.values()).sort((a, b) => {
      if (a.type !== b.type) return a.type === "tree" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [entries, currentPath]);

  const breadcrumbs = useMemo(() => {
    if (!currentPath) return [];
    const parts = currentPath.split("/").filter(Boolean);
    return parts.map((part, idx) => ({
      label: part,
      path: parts.slice(0, idx + 1).join("/"),
    }));
  }, [currentPath]);

  const handleOpenBlob = async (entry) => {
    if (!entry.hash) {
      setBlobError(`No object hash found for ${entry.path}.`);
      return;
    }
    setSelectedFile(entry);
    setLoadingBlob(true);
    setBlobError("");
    try {
      const { data } = await repoApi.blob(owner, repo, entry.hash);
      const content =
        typeof data === "string"
          ? data
          : data?.content ??
            data?.text ??
            data?.blob ??
            JSON.stringify(data, null, 2);
      setBlobContent(String(content ?? ""));
    } catch (err) {
      setBlobContent("");
      setBlobError(err.response?.data?.error || "Failed to load file content.");
    } finally {
      setLoadingBlob(false);
    }
  };

  const handleCopyBlob = () => {
    navigator.clipboard?.writeText(blobContent);
    setCopiedBlob(true);
    setTimeout(() => setCopiedBlob(false), 1600);
  };

  const handleDownloadBlob = () => {
    if (!selectedFile) return;
    const blob = new Blob([blobContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = selectedFile.name || "file.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateBranch = async (e) => {
    e.preventDefault();
    const name = newBranchName.trim();
    if (!name) return;
    setCreatingBranch(true);
    setBranchError("");
    try {
      await repoApi.createBranch(owner, repo, {
        name,
        fromBranch: selectedBranch || repository?.defaultBranch || "main",
      });
      setPickedBranch(name);
      setNewBranchName("");
      setShowBranchModal(false);
      refreshRepo?.();
    } catch (err) {
      setBranchError(err.response?.data?.error || "Failed to create branch.");
    } finally {
      setCreatingBranch(false);
    }
  };

  const handleOpenNewFile = (e) => {
    e.preventDefault();
    const clean = newFilePath.replace(/\\/g, "/").replace(/^\/+/, "").trim();
    if (!clean || clean.includes("..")) return;
    setShowNewFileModal(false);
    setNewFilePath("");
    navigate(`/${owner}/${repo}/edit/${encodeURIComponent(selectedBranch)}/${clean}`);
  };

  const lines = useMemo(() => blobContent.split("\n"), [blobContent]);
  const latestCommitHash = latestCommit?.hash || latestCommit?.oid || "";

  return (
    <div className="space-y-4">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="relative inline-flex items-center text-xs font-medium text-slate-200">
            <GitBranch className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-violet-400" />
            <select
              value={selectedBranch}
              onChange={(e) => {
                if (e.target.value === "..new") {
                  setShowBranchModal(true);
                  return;
                }
                setCurrentPath("");
                setSelectedFile(null);
                setBlobContent("");
                setBlobError("");
                setPickedBranch(e.target.value);
              }}
              aria-label="Select branch"
              className="rounded-xl border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-2 font-mono text-xs text-slate-100 outline-none hover:border-violet-500/50 focus-visible:border-violet-500"
            >
              {(branches.length > 0
                ? branches
                : [{ name: selectedBranch || "main" }]
              ).map((b) => (
                <option key={b.name} value={b.name} className="bg-slate-900">
                  {b.name}
                </option>
              ))}
              {/* ".." is not allowed in Git branch names, so this can't clash */}
              {canWrite && <option value="..new">+ New branch…</option>}
            </select>
          </div>

          <nav className="flex flex-wrap items-center gap-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setCurrentPath("");
                setSelectedFile(null);
                setBlobError("");
              }}
              className={`rounded-lg px-2 py-1 font-mono transition ${
                !currentPath && !selectedFile
                  ? "bg-violet-500/20 font-semibold text-violet-300"
                  : "text-slate-400 hover:bg-slate-800"
              }`}
            >
              {repo}
            </button>
            {breadcrumbs.map((crumb) => (
              <span key={crumb.path} className="inline-flex items-center gap-1">
                <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPath(crumb.path);
                    setSelectedFile(null);
                    setBlobError("");
                  }}
                  className="rounded-lg px-1.5 py-1 font-mono text-slate-200 hover:bg-slate-800"
                >
                  {crumb.label}
                </button>
              </span>
            ))}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {visibleEntries.length > 0 && (
            <a
              href={repoApi.archiveUrl(owner, repo, selectedBranch, "zip")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-violet-500/50 hover:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              ZIP
            </a>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                setNewFilePath(currentPath ? `${currentPath}/` : "");
                setShowNewFileModal(true);
              }}
              className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              New file
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowBranchModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-violet-500/50 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            New branch
          </button>
        </div>
      </div>

      {latestCommit && (
        <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <GitCommit className="h-4 w-4 shrink-0 text-violet-400" />
            <span className="truncate font-semibold text-slate-100">
              {formatAuthorName(
                latestCommit.author || latestCommit.authorName,
                owner
              )}
            </span>
            <span className="truncate text-slate-400">
              {latestCommit.message || "Latest commit"}
            </span>
          </div>
          <Link
            to={
              latestCommitHash
                ? `/${owner}/${repo}/commit/${latestCommitHash}`
                : `/${owner}/${repo}/commits`
            }
            className="shrink-0 font-mono text-[11px] font-semibold text-violet-300 hover:underline"
          >
            {latestCommitHash ? latestCommitHash.slice(0, 7) : "View history"}
          </Link>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {selectedFile ? (
        <div className="glass-panel overflow-hidden rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/80 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setBlobError("");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
              <span className="truncate font-mono text-xs font-semibold text-slate-100">
                {selectedFile.path}
              </span>
              {formatBytes(selectedFile.size) && (
                <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                  {formatBytes(selectedFile.size)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Link
                to={`/${owner}/${repo}/edit/${encodeURIComponent(selectedBranch)}/${selectedFile.path}`}
                className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-xs font-semibold text-violet-300 hover:bg-violet-500/25"
              >
                <Pencil className="h-3.5 w-3.5" />
                {canWrite ? "Edit Live" : "View Live"}
              </Link>
              <button
                type="button"
                onClick={handleCopyBlob}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-violet-500/50"
              >
                {copiedBlob ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedBlob ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={handleDownloadBlob}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-violet-500/50"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            </div>
          </div>

          {loadingBlob ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Loading file content...
            </div>
          ) : (
            <div className="overflow-x-auto bg-[#060911] text-slate-100">
              <table className="w-full border-collapse font-mono text-xs leading-6">
                <tbody>
                  {lines.map((line, i) => (
                    <tr key={i} className="hover:bg-slate-900/80">
                      <td className="w-12 select-none border-r border-slate-800 px-3 text-right text-[11px] text-slate-500">
                        {i + 1}
                      </td>
                      <td className="whitespace-pre px-4">{line || " "}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : loadingTree ? (
        <div className="glass-panel rounded-2xl p-10 text-center text-sm text-slate-400">
          Loading repository files...
        </div>
      ) : visibleEntries.length === 0 && !currentPath ? (
        <div className="glass-panel space-y-4 rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                This repository is empty
              </h2>
              <p className="text-xs text-slate-400">
                Push from VS Code / Git or create your first file right in the live editor.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canWrite && (
                <Link
                  to={`/${owner}/${repo}/edit/${encodeURIComponent(selectedBranch)}/README.md`}
                  className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  Create README.md
                </Link>
              )}
              <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSetupMode("git")}
                  className={`rounded-lg px-3 py-1 font-medium transition ${
                    setupMode === "git"
                      ? "bg-violet-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Git / VS Code
                </button>
                <button
                  type="button"
                  onClick={() => setSetupMode("vh")}
                  className={`rounded-lg px-3 py-1 font-medium transition ${
                    setupMode === "vh"
                      ? "bg-violet-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  vh CLI
                </button>
              </div>
            </div>
          </div>

          {setupMode === "git" ? (
            <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-[#060911] p-4 font-mono text-xs leading-relaxed text-slate-200">
{`git init
git add .
git commit -m "Initial commit"
git branch -M ${selectedBranch || "main"}
git remote add origin ${cloneUrl}
git push -u origin ${selectedBranch || "main"}
# When prompted for password, paste a Personal Access Token from Settings -> Developer tokens`}
            </pre>
          ) : (
            <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-[#060911] p-4 font-mono text-xs leading-relaxed text-slate-200">
{`vh init ${selectedBranch || "main"}
vh track README.md
vh commit -m "Initial commit"
vh push ${owner}/${repo}`}
            </pre>
          )}
        </div>
      ) : (
        <div className="glass-panel overflow-hidden rounded-2xl">
          {currentPath && (
            <button
              type="button"
              onClick={() => {
                const parts = currentPath.split("/").filter(Boolean);
                parts.pop();
                setCurrentPath(parts.join("/"));
              }}
              className="flex w-full items-center gap-3 border-b border-slate-800/80 px-4 py-2.5 text-left text-xs font-medium text-slate-400 hover:bg-slate-800/40"
            >
              <ArrowLeft className="h-4 w-4 text-slate-500" />
              <span className="font-mono">..</span>
            </button>
          )}

          <ul className="divide-y divide-slate-800/70">
            {visibleEntries.map((entry) => {
              const isDir = entry.type === "tree";
              return (
                <li key={entry.path}>
                  <button
                    type="button"
                    onClick={() =>
                      isDir ? setCurrentPath(entry.path) : handleOpenBlob(entry)
                    }
                    className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left text-xs transition hover:bg-slate-800/40"
                  >
                    <span className="inline-flex min-w-0 items-center gap-2.5">
                      {isDir ? (
                        <Folder className="h-4 w-4 shrink-0 text-violet-400" />
                      ) : (
                        <FileCode2 className="h-4 w-4 shrink-0 text-sky-400" />
                      )}
                      <span
                        className={`truncate font-mono ${
                          isDir
                            ? "font-semibold text-slate-100"
                            : "text-slate-300 hover:text-violet-300"
                        }`}
                      >
                        {entry.name}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500">
                      {isDir
                        ? "folder"
                        : formatBytes(entry.size) ||
                          (entry.hash || "").slice(0, 7)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {showBranchModal && (
        <div
          onClick={() => setShowBranchModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-sm rounded-3xl p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Create branch</h3>
              <button
                type="button"
                onClick={() => setShowBranchModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBranch} className="space-y-3">
              <label className="block text-xs font-medium text-slate-300">
                Branch name
                <input
                  type="text"
                  required
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  placeholder="feat/auth-middleware"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-violet-500"
                />
              </label>

              {branchError && (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {branchError}
                </p>
              )}

              <button
                type="submit"
                disabled={creatingBranch}
                className="w-full rounded-xl bg-violet-600 py-2 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:opacity-60"
              >
                {creatingBranch ? "Creating..." : "Create branch"}
              </button>
            </form>
          </div>
        </div>
      )}

      {showNewFileModal && (
        <div
          onClick={() => setShowNewFileModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-sm rounded-3xl p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">New file in live editor</h3>
              <button
                type="button"
                onClick={() => setShowNewFileModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleOpenNewFile} className="space-y-3">
              <label className="block text-xs font-medium text-slate-300">
                File path on <code className="font-mono text-violet-300">{selectedBranch}</code>
                <input
                  type="text"
                  autoFocus
                  required
                  value={newFilePath}
                  onChange={(e) => setNewFilePath(e.target.value)}
                  placeholder="src/hello.js"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-violet-500"
                />
              </label>

              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 py-2 text-xs font-semibold text-white transition hover:brightness-110"
              >
                Open in Monaco + Yjs Editor
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
