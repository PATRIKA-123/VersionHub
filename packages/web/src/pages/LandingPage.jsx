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
  Terminal,
  CheckCircle2,
  GitCommit,
  Folder,
  FileText,
  ArrowRight,
  Lock,
} from "lucide-react";

const COMMIT_NODES = [
  { id: "a1f9c2", label: "init", x: 50, y: 58, msg: "init: bootstrap object store & HEAD", branch: "main" },
  { id: "b4e7d1", label: "tree", x: 135, y: 58, msg: "feat: content-addressed blob & tree writer", branch: "main" },
  { id: "c82a0f", label: "feat", x: 215, y: 26, msg: "feat: three-way merge base resolver", branch: "feat/merge" },
  { id: "d91b44", label: "cli", x: 295, y: 58, msg: "feat: add versionhub fsck & diff commands", branch: "main" },
  { id: "e30c7a", label: "merge", x: 375, y: 58, msg: "merge: feat/merge into main (verified)", branch: "main", verified: true },
];

const CLI_PRESETS = {
  "versionhub init": [
    "Initialized empty Version Hub repository in .versionhub/",
    "HEAD -> refs/heads/main (SHA-256 object store ready)",
  ],
  "versionhub commit": [
    "[main a1f9c2] feat: add Smart HTTP push handler",
    " 3 files changed, 142 insertions(+), 18 deletions(-)",
  ],
  "versionhub diff": [
    "diff --git a/src/storage.js b/src/storage.js",
    "- return sha1(content);",
    "+ return sha256(content);",
  ],
  "versionhub push": [
    "Enumerating objects: 14, done.",
    "Writing objects: 100% (14/14), 4.2 KiB | done.",
    "To versionhub.local/patrika/core-engine.git",
    "   b4e7d1..e30c7a  main -> main (fast-forward verified)",
  ],
};

const CAPABILITIES = [
  {
    id: "storage",
    title: "Content-addressed storage",
    desc: "Every file blob, directory tree, and commit snapshot is keyed by cryptographic hash, eliminating silent corruption.",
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
    title: "Three-way merge with conflict handling",
    desc: "Compare common ancestors accurately, auto-resolve clean diffs, and surface exact conflict markers when manual review is needed.",
    detail: "Deterministic merge-base detection keeps parallel feature branches safe to integrate.",
    badge: "Ancestor-aware merges",
    icon: GitMerge,
  },
  {
    id: "perms",
    title: "Read and write permissions",
    desc: "Fine-grained branch protection and revocable Personal Access Tokens enforced on every fetch and push.",
    detail: "Scoped tokens let VS Code and CLI tools authenticate without exposing your account password.",
    badge: "Scoped PAT auth",
    icon: KeyRound,
  },
  {
    id: "fsck",
    title: "Integrity checks (fsck)",
    desc: "Run instant object-graph audits locally or in CI to verify every reachable blob, tree, and commit pointer.",
    detail: "Detects dangling refs, truncated objects, or mismatched checksums before deployment.",
    badge: "Zero silent drift",
    icon: ShieldCheck,
  },
  {
    id: "cli",
    title: "Clean command-line tool",
    desc: "Predictable verbs, human-readable diffs, and scriptable exit codes designed so you stay in flow.",
    detail: "Works directly alongside your existing Git workflow, VS Code terminal, and Smart HTTP endpoints.",
    badge: "Native CLI UX",
    icon: Terminal,
  },
];

const WORKSPACE_FILES = {
  main: [
    { name: "src/storage/", type: "dir", msg: "feat: content-addressed SHA-256 object store", time: "2h ago" },
    { name: "src/merge/", type: "dir", msg: "feat: three-way merge engine & conflict resolver", time: "1d ago" },
    { name: "src/http/", type: "dir", msg: "fix: enforce fast-forward check on push", time: "3d ago" },
    { name: "README.md", type: "file", msg: "docs: add local setup & PAT auth guide", time: "4d ago" },
  ],
  "feat/merge": [
    { name: "src/storage/", type: "dir", msg: "feat: content-addressed SHA-256 object store", time: "2h ago" },
    { name: "src/merge/", type: "dir", msg: "wip: inline conflict hunk markers", time: "18m ago" },
    { name: "tests/merge.test.js", type: "file", msg: "test: cover criss-cross merge base cases", time: "42m ago" },
    { name: "README.md", type: "file", msg: "docs: add local setup & PAT auth guide", time: "4d ago" },
  ],
};

const fadeUp = {
  hidden: { opacity: 0, y: 28 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: "easeOut" } },
};

export default function LandingPage({ user = null }) {
  const navigate = useNavigate();
  const [selectedCommit, setSelectedCommit] = useState(COMMIT_NODES[4]);
  const [cliOutput, setCliOutput] = useState(CLI_PRESETS["versionhub push"]);
  const [cliInput, setCliInput] = useState("");
  const [activeCap, setActiveCap] = useState(CAPABILITIES[0]);
  const [branch, setBranch] = useState("main");

  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 });

  const openAuth = (mode) => navigate(mode === "signup" ? "/signup" : "/login");

  const runCli = (cmd) => {
    const clean = cmd.trim().toLowerCase();
    if (!clean) return;
    if (CLI_PRESETS[clean]) {
      setCliOutput([`$ ${clean}`, ...CLI_PRESETS[clean]]);
    } else {
      setCliOutput([`$ ${clean}`, "Try: versionhub init | versionhub commit | versionhub diff | versionhub push"]);
    }
    setCliInput("");
  };

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#F6F7FB] text-slate-800 flex flex-col">
      {/* Scroll Progress Light Bar */}
      <motion.div
        style={{ scaleX }}
        className="fixed inset-x-0 top-0 z-50 h-0.5 origin-left bg-gradient-to-r from-violet-600 via-fuchsia-500 to-sky-400"
      />

      {/* Animated Translucent Ambient Light Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-orb-slow absolute -top-24 -left-24 h-96 w-96 rounded-full bg-violet-400/25 blur-3xl" />
        <div className="animate-orb-slower absolute top-40 -right-24 h-[420px] w-[420px] rounded-full bg-sky-300/30 blur-3xl" />
        <div className="animate-orb-slow absolute bottom-10 left-1/3 h-80 w-80 rounded-full bg-emerald-300/25 blur-3xl" />
      </div>

      {/* Frosted Glass Sticky Navbar */}
      <header className="sticky top-0 z-40 h-16 border-b border-white/70 bg-white/60 backdrop-blur-xl shadow-sm shadow-slate-900/[0.03]">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <a href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-600 text-white shadow-md shadow-violet-500/30">
              <GitBranch className="h-4 w-4 stroke-[2.5]" />
            </div>
            <span className="text-sm font-bold tracking-tight text-slate-900">Version Hub</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-slate-600">
            <a href="#features" className="hover:text-violet-600 transition">Features</a>
            <a href="#how-it-works" className="hover:text-violet-600 transition">How it works</a>
            <a href="#workspace" className="hover:text-violet-600 transition">Workspace</a>
          </nav>

          <div className="flex items-center gap-2.5">
            {user ? (
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => navigate("/dashboard")}
                className="btn-light rounded-xl bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-violet-500/30 hover:bg-violet-500 hover:shadow-lg hover:shadow-violet-500/40 transition"
              >
                Dashboard
              </motion.button>
            ) : (
              <>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => openAuth("login")}
                  className="btn-light rounded-xl border border-slate-200/80 bg-white/70 px-3.5 py-1.5 text-xs font-semibold text-slate-700 backdrop-blur hover:bg-white hover:shadow-md hover:shadow-violet-500/10 transition"
                >
                  Sign in
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => openAuth("signup")}
                  className="btn-light rounded-xl bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-violet-500/30 hover:bg-violet-500 hover:shadow-lg hover:shadow-violet-500/40 transition"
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
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="lg:col-span-5 space-y-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/65 px-3.5 py-1 text-[11px] font-medium text-slate-700 shadow-sm backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              v1.0 · Deterministic VCS
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl leading-[1.1]">
              Version control you can trust, built from scratch.
            </h1>

            <p className="text-sm leading-relaxed text-slate-600">
              Deterministic history, safe pushes that never overwrite teammates&apos; work,
              and a clean CLI. Click any commit node or run a command on the right to try it live.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => openAuth("signup")}
                className="btn-light inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-500/30 hover:bg-violet-500 transition"
              >
                Get started <ArrowRight className="h-3.5 w-3.5" />
              </motion.button>
              <motion.a
                href="#workspace"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                className="btn-light rounded-xl border border-white/80 bg-white/65 px-5 py-2.5 text-xs font-semibold text-slate-800 backdrop-blur-md shadow-sm hover:bg-white transition"
              >
                View workspace
              </motion.a>
            </div>
          </motion.div>

          {/* Right Interactive Glass Stack */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.12 }}
            className="lg:col-span-7 space-y-4"
          >
            {/* Interactive Commit Graph Card */}
            <div className="rounded-2xl border border-white/80 bg-white/60 p-5 shadow-xl shadow-slate-900/[0.06] backdrop-blur-xl">
              <div className="mb-3 flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-2 font-mono text-slate-700">
                  <GitCommit className="h-3.5 w-3.5 text-violet-600" />
                  Commit Graph · clickable nodes
                </span>
                <span className="font-mono font-medium text-emerald-600">
                  branch: {selectedCommit.branch}
                </span>
              </div>

              <svg viewBox="0 0 430 90" className="w-full h-24 overflow-visible">
                <line x1="50" y1="58" x2="135" y2="58" stroke="#C4B5FD" strokeWidth="2.5" />
                <line x1="135" y1="58" x2="295" y2="58" stroke="#C4B5FD" strokeWidth="2.5" />
                <path d="M135 58 C 165 58, 175 26, 215 26" fill="none" stroke="#7C3AED" strokeWidth="2" />
                <path d="M215 26 C 265 26, 330 58, 375 58" fill="none" stroke="#7C3AED" strokeWidth="2" />
                <line x1="295" y1="58" x2="375" y2="58" stroke="#C4B5FD" strokeWidth="2.5" />

                {COMMIT_NODES.map((node) => {
                  const isActive = selectedCommit.id === node.id;
                  return (
                    <g key={node.id} onClick={() => setSelectedCommit(node)} className="cursor-pointer">
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={isActive ? 11 : 7}
                        className="transition-all duration-200"
                        fill={node.verified ? "#10B981" : isActive ? "#7C3AED" : "#FFFFFF"}
                        stroke={node.verified ? "#A7F3D0" : "#7C3AED"}
                        strokeWidth={isActive ? 3 : 2}
                      />
                      <text
                        x={node.x}
                        y={node.y + (node.y < 40 ? -15 : 23)}
                        textAnchor="middle"
                        className="fill-slate-600 font-mono text-[10px]"
                      >
                        {node.label}
                      </text>
                    </g>
                  );
                })}
              </svg>

              <div className="mt-2 rounded-xl border border-slate-200/70 bg-white/75 px-3.5 py-2.5 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-violet-600">{selectedCommit.id}</span>
                  <span className="text-slate-700">{selectedCommit.msg}</span>
                </div>
                {selectedCommit.verified && (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                    <CheckCircle2 className="h-3 w-3" /> verified
                  </span>
                )}
              </div>
            </div>

            {/* Interactive CLI Glass Card */}
            <div className="overflow-hidden rounded-2xl border border-white/80 bg-white/60 shadow-xl shadow-slate-900/[0.06] backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 px-4 py-2.5 text-[11px]">
                <span className="font-mono text-slate-600">~/projects/core-engine</span>
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(CLI_PRESETS).map((cmd) => (
                    <motion.button
                      key={cmd}
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={() => runCli(cmd)}
                      className="btn-light rounded-lg border border-slate-200/80 bg-white/75 px-2.5 py-0.5 font-mono text-[10px] font-medium text-slate-700 hover:border-violet-400 hover:text-violet-700 transition"
                    >
                      {cmd}
                    </motion.button>
                  ))}
                </div>
              </div>

              <div className="bg-slate-900/90 p-4 font-mono text-[11px] space-y-1 text-slate-200">
                {cliOutput.map((line, i) => (
                  <div
                    key={i}
                    className={
                      line.startsWith("+")
                        ? "text-emerald-300"
                        : line.startsWith("-")
                        ? "text-rose-300"
                        : line.startsWith("$")
                        ? "text-violet-300"
                        : "text-slate-200"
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
                  className="flex items-center gap-2 pt-2 border-t border-white/10 mt-2"
                >
                  <span className="text-emerald-400">$</span>
                  <input
                    type="text"
                    value={cliInput}
                    onChange={(e) => setCliInput(e.target.value)}
                    placeholder="Type a Version Hub command and press Enter..."
                    className="w-full bg-transparent text-white placeholder-slate-400 outline-none"
                  />
                </form>
              </div>
            </div>
          </motion.div>
        </section>

        {/* 3x2 INTEGRITY CAPABILITIES GRID */}
        <motion.section
          id="features"
          variants={fadeUp}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="mx-auto max-w-6xl px-4 py-16 sm:px-6 space-y-8"
        >
          <div className="max-w-xl">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Built around integrity, not workarounds.
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Select any capability below to inspect how Version Hub handles your repository history under the hood.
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
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setActiveCap(cap)}
                  className={`btn-light text-left rounded-2xl border p-5 backdrop-blur-xl transition ${
                    isSelected
                      ? "border-violet-400/80 bg-white/85 shadow-xl shadow-violet-500/15"
                      : "border-white/80 bg-white/55 hover:bg-white/80 shadow-sm"
                  }`}
                >
                  <div
                    className={`mb-4 flex h-10 w-10 items-center justify-center rounded-xl transition ${
                      isSelected
                        ? "bg-violet-600 text-white shadow-md shadow-violet-500/30"
                        : "bg-violet-100 text-violet-700"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{cap.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{cap.desc}</p>
                </motion.button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-200/80 bg-white/70 px-5 py-3.5 text-xs backdrop-blur-xl shadow-sm">
            <div className="flex items-center gap-3">
              <span className="rounded-lg bg-violet-100 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-violet-700">
                Active: {activeCap.title}
              </span>
              <span className="text-slate-700">{activeCap.detail}</span>
            </div>
            <span className="font-mono text-[11px] font-semibold text-emerald-600">{activeCap.badge}</span>
          </div>
        </motion.section>

        {/* HOW IT WORKS */}
        <motion.section
          id="how-it-works"
          variants={fadeUp}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="mx-auto max-w-6xl px-4 py-16 sm:px-6 space-y-8"
        >
          <div className="max-w-lg">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              How it works
            </h2>
            <p className="mt-2 text-xs text-slate-600">
              From your local working tree to a verified team merge in three clear steps.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[
              {
                step: "STEP 1",
                cmd: "versionhub commit",
                title: "1. Commit locally",
                desc: "Stage changes and record immutable, content-addressed snapshots offline in milliseconds.",
                icon: FileText,
              },
              {
                step: "STEP 2",
                cmd: "versionhub push",
                title: "2. Push to Version Hub",
                desc: "Transfer only missing objects over an encrypted stream with automatic fast-forward safety checks.",
                icon: Lock,
              },
              {
                step: "STEP 3",
                cmd: "versionhub merge",
                title: "3. Review and merge",
                desc: "Inspect clean diffs, run three-way merges with explicit conflict markers, and ship with confidence.",
                icon: GitMerge,
              },
            ].map(({ step, cmd, title, desc, icon: Icon }) => (
              <motion.div
                key={step}
                whileHover={{ y: -4 }}
                className="rounded-2xl border border-white/80 bg-white/60 p-5 space-y-4 backdrop-blur-xl shadow-lg shadow-slate-900/[0.04]"
              >
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="rounded-md bg-violet-100 px-2 py-0.5 font-semibold text-violet-700">
                    {step}
                  </span>
                  <span className="text-slate-500">{cmd}</span>
                </div>
                <div className="flex h-24 items-center justify-center rounded-xl border border-slate-200/70 bg-white/70">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{desc}</p>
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
          className="mx-auto max-w-6xl px-4 py-16 sm:px-6 space-y-8"
        >
          <div className="mx-auto max-w-lg text-center">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              A workspace designed for reading code.
            </h2>
            <p className="mt-2 text-xs text-slate-600">
              Switch branches inside the live preview below to see instant file tree and commit updates.
            </p>
          </div>

          <div className="mx-auto max-w-4xl overflow-hidden rounded-2xl border border-white/80 bg-white/65 shadow-2xl shadow-slate-900/[0.08] backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-slate-200/70 bg-white/70 px-4 py-2.5 text-[11px]">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </div>
              <span className="font-mono font-medium text-slate-600">versionhub / core-engine</span>
              <div className="flex items-center gap-1.5">
                {["main", "feat/merge"].map((b) => (
                  <motion.button
                    key={b}
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={() => setBranch(b)}
                    className={`rounded-lg px-2.5 py-0.5 font-mono text-[10px] font-medium transition ${
                      branch === b
                        ? "bg-violet-600 text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {b}
                  </motion.button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-200/60 text-xs">
              {WORKSPACE_FILES[branch].map((item) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-violet-50/50 transition"
                >
                  <div className="flex items-center gap-2.5 font-mono font-medium text-slate-800">
                    {item.type === "dir" ? (
                      <Folder className="h-4 w-4 text-violet-600" />
                    ) : (
                      <FileText className="h-4 w-4 text-slate-400" />
                    )}
                    <span>{item.name}</span>
                  </div>
                  <span className="hidden sm:inline truncate text-slate-600 flex-1 text-left">
                    {item.msg}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-slate-400">{item.time}</span>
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
          <div className="flex flex-col items-start justify-between gap-6 rounded-3xl border border-white/80 bg-white/65 p-8 shadow-xl shadow-violet-500/10 backdrop-blur-xl sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">
                Ready to host code with confidence?
              </h2>
              <p className="mt-1.5 text-xs text-slate-600">
                Create your first repository in seconds, or connect Version Hub directly from VS Code.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => openAuth("signup")}
                className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-500/30 hover:bg-violet-500 transition"
              >
                Get started <ArrowRight className="h-3.5 w-3.5" />
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => openAuth("login")}
                className="btn-light rounded-xl border border-slate-200/80 bg-white/80 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-white transition"
              >
                Sign in
              </motion.button>
            </div>
          </div>
        </motion.section>
      </main>

      <footer className="relative z-10 border-t border-white/70 bg-white/45 py-5 text-[11px] text-slate-500 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 sm:px-6">
          <span>© 2026 Version Hub. All rights reserved.</span>
          <div className="flex items-center gap-4">
            <span className="cursor-pointer hover:text-violet-600">Docs</span>
            <span className="cursor-pointer hover:text-violet-600">Status</span>
            <span className="cursor-pointer hover:text-violet-600">Security</span>
          </div>
        </div>
      </footer>

    </div>
  );
}
