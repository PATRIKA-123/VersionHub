import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useScroll, useSpring } from "framer-motion";
import {
  GitBranch,
  Database,
  ShieldAlert,
  GitMerge,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  GitCommit,
  Folder,
  FileText,
  ArrowRight,
  Lock,
  ChevronDown,
  Copy,
  Check,
  Sparkles,
  Box,
} from "lucide-react";

const COMMIT_NODES = [
  { id: "a1f9c2", label: "init", x: 50, y: 58, msg: "init: bootstrap object store & HEAD", branch: "main" },
  { id: "b4e7d1", label: "tree", x: 135, y: 58, msg: "feat: content-addressed blob & tree writer", branch: "main" },
  { id: "c82a0f", label: "feat", x: 215, y: 26, msg: "feat: three-way merge base resolver", branch: "feat/merge" },
  { id: "d91b44", label: "cli", x: 295, y: 58, msg: "feat: add vh fsck & diff commands", branch: "main" },
  { id: "e30c7a", label: "merge", x: 375, y: 58, msg: "merge: feat/merge into main (verified)", branch: "main", verified: true },
];

const CLI_PRESETS = {
  "vh init": [
    "Initialized empty VersionHub repository in .versionhub/",
    "HEAD -> refs/heads/main (SHA-256 object store ready)",
  ],
  "vh commit": [
    "[main a1f9c2] feat: add Smart HTTP push handler",
    " 3 files changed, 142 insertions(+), 18 deletions(-)",
  ],
  "vh fsck": [
    "Scanning .versionhub/objects...",
    "Integrity OK: verified 28 object(s) with SHA-256.",
  ],
  "vh push": [
    "Enumerating objects: 14, done.",
    "Writing objects: 100% (14/14), 4.2 KiB | done.",
    "To http://localhost:5000/patrika/core-engine",
    "   b4e7d1..e30c7a  main -> main (fast-forward verified)",
  ],
};

const CAPABILITIES = [
  {
    id: "storage",
    title: "Content-addressed storage",
    desc: "Every file blob, directory tree, and commit snapshot is keyed by SHA-256 hash, eliminating silent corruption.",
    detail: "Blobs and trees are stored immutably under SHA-256 keys—identical files deduplicate automatically.",
    badge: "SHA-256 deduplication",
    icon: Database,
  },
  {
    id: "safe-push",
    title: "Safe pushes that never overwrite",
    desc: "Non-fast-forward updates are rejected by default with clear divergence context so remote history stays intact.",
    detail: "Every remote ref update validates ancestor lineage before moving the branch pointer.",
    badge: "Fast-forward enforced",
    icon: ShieldAlert,
  },
  {
    id: "merge",
    title: "Merge Rooms & conflict handling",
    desc: "Compare branches with unified or split diffs, discuss inline, and ship fast-forward merges with confidence.",
    detail: "Dedicated Merge Rooms keep reviews, commit lineage, and branch status in one view.",
    badge: "Ancestor-aware merges",
    icon: GitMerge,
  },
  {
    id: "perms",
    title: "Scoped Personal Access Tokens",
    desc: "Fine-grained repository access and revocable PATs enforced on every CLI fetch and push.",
    detail: "Authenticate seamlessly from your terminal without exposing your account password.",
    badge: "Scoped PAT auth",
    icon: KeyRound,
  },
  {
    id: "fsck",
    title: "Integrity checks (fsck)",
    desc: "Run instant object-graph audits locally or in the web UI to verify every reachable blob, tree, and commit.",
    detail: "Detects dangling refs, truncated objects, or mismatched checksums before deployment.",
    badge: "Zero silent drift",
    icon: ShieldCheck,
  },
  {
    id: "profiles",
    title: "3D Developer Profiles",
    desc: "Customize your 3D developer persona, track yearly commit streaks, and showcase your repositories.",
    detail: "Interactive 3D avatar studio paired with a full-year contribution heatmap.",
    badge: "3D Avatar Studio",
    icon: Box,
  },
];

const WORKSPACE_FILES = {
  main: [
    { name: "packages/engine/", type: "dir", msg: "feat: content-addressed SHA-256 object store", time: "2h ago" },
    { name: "packages/cli/", type: "dir", msg: "feat: vh push, pull & fsck commands", time: "1d ago" },
    { name: "packages/server/", type: "dir", msg: "fix: enforce PAT & repo access middleware", time: "3d ago" },
    { name: "README.md", type: "file", msg: "docs: add local setup & PAT auth guide", time: "4d ago" },
  ],
  "feat/merge": [
    { name: "packages/engine/", type: "dir", msg: "feat: content-addressed SHA-256 object store", time: "2h ago" },
    { name: "packages/web/", type: "dir", msg: "feat: 3D avatar studio & dark workspace UI", time: "18m ago" },
    { name: "tests/engine.test.js", type: "file", msg: "test: verify tree restoration & hash checks", time: "42m ago" },
    { name: "README.md", type: "file", msg: "docs: add local setup & PAT auth guide", time: "4d ago" },
  ],
};

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: "easeOut" } },
};

export default function LandingPage({ user = null }) {
  const navigate = useNavigate();
  const [selectedCommit, setSelectedCommit] = useState(COMMIT_NODES[4]);
  const [cliOutput, setCliOutput] = useState(CLI_PRESETS["vh push"]);
  const [cliInput, setCliInput] = useState("");
  const [activeCap, setActiveCap] = useState(CAPABILITIES[0]);
  const [branch, setBranch] = useState("main");
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [openMenu, setOpenMenu] = useState(null);

  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 });

  const openAuth = (mode) => navigate(mode === "signup" ? "/signup" : "/login");

  const runCli = (cmd) => {
    const clean = cmd.trim().toLowerCase();
    if (!clean) return;
    if (CLI_PRESETS[clean]) {
      setCliOutput([`$ ${clean}`, ...CLI_PRESETS[clean]]);
    } else {
      setCliOutput([`$ ${clean}`, "Try: vh init | vh commit | vh fsck | vh push"]);
    }
    setCliInput("");
  };

  const handleCopyInstall = () => {
    navigator.clipboard?.writeText("npm run vh -- init");
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1600);
  };

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-[#080c16] text-slate-200">
      {/* Scroll Progress Light Bar */}
      <motion.div
        style={{ scaleX }}
        className="fixed inset-x-0 top-0 z-50 h-0.5 origin-left bg-gradient-to-r from-violet-500 via-fuchsia-500 to-sky-400"
      />

      {/* Ambient Glow Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-orb-slow absolute -top-28 -left-24 h-96 w-96 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="animate-orb-slower absolute top-40 -right-24 h-[440px] w-[440px] rounded-full bg-sky-500/15 blur-3xl" />
        <div className="animate-orb-slow absolute bottom-10 left-1/3 h-80 w-80 rounded-full bg-emerald-500/10 blur-3xl" />
      </div>

      {/* Subtle Dev Grid */}
      <div className="bg-dev-grid pointer-events-none fixed inset-0 opacity-50" />

      {/* Sticky Glass Navbar */}
      <header className="sticky top-0 z-40 h-16 border-b border-slate-800/80 bg-[#080c16]/75 backdrop-blur-xl">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <a href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-sky-500 text-white shadow-md shadow-violet-600/30">
              <GitBranch className="h-4 w-4 stroke-[2.5]" />
            </div>
            <span className="text-sm font-bold tracking-tight text-white">
              VersionHub
            </span>
          </a>

          <nav className="hidden items-center gap-6 text-xs font-medium text-slate-300 md:flex">
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "product" ? null : "product")}
                className="inline-flex items-center gap-1 py-2 transition hover:text-white"
              >
                Product <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>
              {openMenu === "product" && (
                <div
                  onMouseLeave={() => setOpenMenu(null)}
                  className="absolute left-0 mt-1 w-60 rounded-2xl border border-slate-800 bg-[#0d1322]/95 p-2 shadow-2xl backdrop-blur-xl"
                >
                  <a
                    href="#features"
                    onClick={() => setOpenMenu(null)}
                    className="block rounded-xl px-3 py-2 hover:bg-slate-800/80"
                  >
                    <p className="font-semibold text-white">SHA-256 Engine</p>
                    <p className="text-[11px] text-slate-400">Content-addressed blobs & trees</p>
                  </a>
                  <a
                    href="#workspace"
                    onClick={() => setOpenMenu(null)}
                    className="block rounded-xl px-3 py-2 hover:bg-slate-800/80"
                  >
                    <p className="font-semibold text-white">Code Explorer</p>
                    <p className="text-[11px] text-slate-400">Branches, diffs & Merge Rooms</p>
                  </a>
                </div>
              )}
            </div>

            <a href="#features" className="transition hover:text-white">
              Features
            </a>
            <a href="#how-it-works" className="transition hover:text-white">
              How it works
            </a>
            <a href="#workspace" className="transition hover:text-white">
              Workspace
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {user ? (
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => navigate("/dashboard")}
                className="btn-light rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-violet-600/30 transition hover:brightness-110"
              >
                Open Dashboard
              </motion.button>
            ) : (
              <>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => openAuth("login")}
                  className="rounded-xl border border-slate-700/80 bg-slate-900/80 px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-violet-500/50 hover:text-white"
                >
                  Sign in
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => openAuth("signup")}
                  className="btn-light rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-violet-600/30 transition hover:brightness-110"
                >
                  Get started
                </motion.button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1">
        {/* HERO SECTION */}
        <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:py-24">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
            className="space-y-6 lg:col-span-5"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3.5 py-1 text-[11px] font-medium text-violet-300">
              <Sparkles className="h-3 w-3 text-sky-400" />
              v1.0 · Self-Hosted JS Git Engine
            </div>

            <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl">
              Version control you can{" "}
              <span className="bg-gradient-to-r from-violet-400 via-fuchsia-400 to-sky-400 bg-clip-text text-transparent">
                cryptographically
              </span>{" "}
              verify.
            </h1>

            <p className="text-sm leading-relaxed text-slate-400">
              Deterministic SHA-256 history, fast-forward safe pushes, Merge Rooms,
              and 3D developer profiles — built from scratch on your own infrastructure.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => openAuth("signup")}
                className="btn-light inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/30 transition hover:brightness-110"
              >
                Get started free <ArrowRight className="h-3.5 w-3.5" />
              </motion.button>

              <button
                type="button"
                onClick={handleCopyInstall}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/90 px-4 py-2.5 font-mono text-xs text-slate-300 transition hover:border-violet-500/50 hover:text-white"
              >
                <span>npm run vh -- init</span>
                {copiedCmd ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-slate-500" />
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                SHA-256 Object Store
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Scoped PATs & Google OAuth
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Built-in Merge Rooms
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                3D Developer Profiles
              </span>
            </div>
          </motion.div>

          {/* Right Interactive Glass Stack */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="space-y-4 lg:col-span-7"
          >
            {/* Interactive Commit Graph Card */}
            <div className="glass-panel rounded-2xl p-5">
              <div className="mb-3 flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-2 font-mono text-slate-300">
                  <GitCommit className="h-3.5 w-3.5 text-violet-400" />
                  Commit Graph · clickable nodes
                </span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono font-medium text-emerald-300">
                  branch: {selectedCommit.branch}
                </span>
              </div>

              <svg viewBox="0 0 430 90" className="h-24 w-full overflow-visible">
                <line x1="50" y1="58" x2="135" y2="58" stroke="#6d28d9" strokeWidth="2.5" />
                <line x1="135" y1="58" x2="295" y2="58" stroke="#6d28d9" strokeWidth="2.5" />
                <path d="M135 58 C 165 58, 175 26, 215 26" fill="none" stroke="#38bdf8" strokeWidth="2" />
                <path d="M215 26 C 265 26, 330 58, 375 58" fill="none" stroke="#38bdf8" strokeWidth="2" />
                <line x1="295" y1="58" x2="375" y2="58" stroke="#6d28d9" strokeWidth="2.5" />

                {COMMIT_NODES.map((node) => {
                  const isActive = selectedCommit.id === node.id;
                  return (
                    <g key={node.id} onClick={() => setSelectedCommit(node)} className="cursor-pointer">
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={isActive ? 11 : 7}
                        className="transition-all duration-200"
                        fill={node.verified ? "#10b981" : isActive ? "#8b5cf6" : "#0f172a"}
                        stroke={node.verified ? "#6ee7b7" : "#a78bfa"}
                        strokeWidth={isActive ? 3 : 2}
                      />
                      <text
                        x={node.x}
                        y={node.y + (node.y < 40 ? -15 : 23)}
                        textAnchor="middle"
                        className="fill-slate-400 font-mono text-[10px]"
                      >
                        {node.label}
                      </text>
                    </g>
                  );
                })}
              </svg>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 font-mono text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-violet-400">{selectedCommit.id}</span>
                  <span className="text-slate-300">{selectedCommit.msg}</span>
                </div>
                {selectedCommit.verified && (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" /> verified
                  </span>
                )}
              </div>
            </div>

            {/* Interactive CLI Glass Card */}
            <div className="glass-panel overflow-hidden rounded-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-slate-900/60 px-4 py-2.5 text-[11px]">
                <span className="font-mono text-slate-400">~/projects/core-engine</span>
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(CLI_PRESETS).map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => runCli(cmd)}
                      className="rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 py-0.5 font-mono text-[10px] font-medium text-slate-300 transition hover:border-violet-500/60 hover:text-white"
                    >
                      {cmd}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1 bg-[#060911] p-4 font-mono text-[11px] text-slate-300">
                {cliOutput.map((line, i) => (
                  <div
                    key={i}
                    className={
                      line.startsWith("+")
                        ? "text-emerald-400"
                        : line.startsWith("-")
                        ? "text-rose-400"
                        : line.startsWith("$")
                        ? "text-violet-400"
                        : "text-slate-300"
                    }
                  >
                    {line}
                  </div>
                ))}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runCli(cliInput);
                  }}
                  className="mt-2 flex items-center gap-2 border-t border-slate-800/80 pt-2"
                >
                  <span className="text-emerald-400">$</span>
                  <input
                    type="text"
                    value={cliInput}
                    onChange={(e) => setCliInput(e.target.value)}
                    placeholder="Type a vh command (e.g. vh fsck) and press Enter..."
                    className="w-full bg-transparent text-white placeholder-slate-500 outline-none"
                  />
                </form>
              </div>
            </div>
          </motion.div>
        </section>

        {/* CAPABILITIES GRID */}
        <motion.section
          id="features"
          variants={fadeUp}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="mx-auto max-w-6xl space-y-8 px-4 py-16 sm:px-6"
        >
          <div className="max-w-xl">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Built around integrity, not workarounds.
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Select any capability below to inspect how VersionHub handles your repository history under the hood.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              const isSelected = activeCap.id === cap.id;
              return (
                <motion.button
                  key={cap.id}
                  type="button"
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setActiveCap(cap)}
                  className={`rounded-2xl border p-5 text-left transition ${
                    isSelected
                      ? "border-violet-500/60 bg-violet-950/30 shadow-xl shadow-violet-950/40"
                      : "border-slate-800/80 bg-slate-900/55 hover:border-slate-700 hover:bg-slate-900/80"
                  }`}
                >
                  <div
                    className={`mb-4 flex h-10 w-10 items-center justify-center rounded-xl transition ${
                      isSelected
                        ? "bg-gradient-to-br from-violet-600 to-sky-500 text-white shadow-md shadow-violet-600/30"
                        : "bg-violet-500/10 text-violet-400 ring-1 ring-violet-500/20"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-bold text-white">{cap.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{cap.desc}</p>
                </motion.button>
              );
            })}
          </div>

          <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3.5 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-lg border border-violet-500/30 bg-violet-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-violet-300">
                Active: {activeCap.title}
              </span>
              <span className="text-slate-300">{activeCap.detail}</span>
            </div>
            <span className="font-mono text-[11px] font-semibold text-emerald-400">
              {activeCap.badge}
            </span>
          </div>
        </motion.section>

        {/* HOW IT WORKS */}
        <motion.section
          id="how-it-works"
          variants={fadeUp}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="mx-auto max-w-6xl space-y-8 px-4 py-16 sm:px-6"
        >
          <div className="max-w-lg">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              How it works
            </h2>
            <p className="mt-2 text-xs text-slate-400">
              From your local working tree to a verified team merge in three clear steps.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[
              {
                step: "STEP 1",
                cmd: "vh commit",
                title: "1. Commit locally",
                desc: "Stage changes and record immutable, content-addressed snapshots offline in milliseconds.",
                icon: FileText,
              },
              {
                step: "STEP 2",
                cmd: "vh push",
                title: "2. Push to VersionHub",
                desc: "Transfer objects over authenticated HTTP with automatic fast-forward safety checks.",
                icon: Lock,
              },
              {
                step: "STEP 3",
                cmd: "Merge Room",
                title: "3. Review and merge",
                desc: "Inspect clean unified or split diffs, discuss inline, and ship with confidence.",
                icon: GitMerge,
              },
            ].map(({ step, cmd, title, desc, icon: Icon }) => (
              <motion.div
                key={step}
                whileHover={{ y: -3 }}
                className="glass-panel space-y-4 rounded-2xl p-5"
              >
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className="rounded-md bg-violet-500/15 px-2 py-0.5 font-semibold text-violet-300">
                    {step}
                  </span>
                  <span className="text-slate-400">{cmd}</span>
                </div>
                <div className="flex h-20 items-center justify-center rounded-xl border border-slate-800 bg-slate-950/60">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30">
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{desc}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.section>

        {/* WORKSPACE LIVE PREVIEW */}
        <motion.section
          id="workspace"
          variants={fadeUp}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="mx-auto max-w-6xl space-y-8 px-4 py-16 sm:px-6"
        >
          <div className="mx-auto max-w-lg text-center">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              A workspace designed for reading code.
            </h2>
            <p className="mt-2 text-xs text-slate-400">
              Switch branches inside the live preview below to see instant file tree and commit updates.
            </p>
          </div>

          <div className="glass-panel mx-auto max-w-4xl overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-800/80 bg-slate-900/70 px-4 py-2.5 text-[11px]">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
              </div>
              <span className="font-mono font-medium text-slate-300">
                versionhub / core-engine
              </span>
              <div className="flex items-center gap-1.5">
                {["main", "feat/merge"].map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBranch(b)}
                    className={`rounded-lg px-2.5 py-0.5 font-mono text-[10px] font-medium transition ${
                      branch === b
                        ? "bg-violet-600 text-white"
                        : "bg-slate-800 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-800/70 text-xs">
              {WORKSPACE_FILES[branch].map((item) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between gap-4 px-5 py-3 transition hover:bg-slate-800/40"
                >
                  <div className="flex items-center gap-2.5 font-mono font-medium text-slate-200">
                    {item.type === "dir" ? (
                      <Folder className="h-4 w-4 text-violet-400" />
                    ) : (
                      <FileText className="h-4 w-4 text-slate-500" />
                    )}
                    <span>{item.name}</span>
                  </div>
                  <span className="hidden flex-1 truncate text-left text-slate-400 sm:inline">
                    {item.msg}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-slate-500">
                    {item.time}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </motion.section>

        {/* BOTTOM CTA */}
        <motion.section
          variants={fadeUp}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.2 }}
          className="mx-auto max-w-6xl px-4 py-16 sm:px-6"
        >
          <div className="glass-panel flex flex-col items-start justify-between gap-6 rounded-3xl p-8 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-bold text-white sm:text-2xl">
                Ready to host code with confidence?
              </h2>
              <p className="mt-1.5 text-xs text-slate-400">
                Create your first repository in seconds, customize your 3D avatar, and push via CLI.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => openAuth("signup")}
                className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/30 transition hover:brightness-110"
              >
                Get started <ArrowRight className="h-3.5 w-3.5" />
              </motion.button>
              <button
                type="button"
                onClick={() => openAuth("login")}
                className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-violet-500/50"
              >
                Sign in
              </button>
            </div>
          </div>
        </motion.section>
      </main>

      <footer className="relative z-10 border-t border-slate-800/80 bg-[#080c16]/80 py-6 text-[11px] text-slate-500">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
          <span>© 2026 VersionHub. Independent developer platform.</span>
          <div className="flex items-center gap-5">
            <a href="#features" className="hover:text-slate-300">Features</a>
            <a href="#how-it-works" className="hover:text-slate-300">CLI Workflow</a>
            <a href="#workspace" className="hover:text-slate-300">Workspace</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
