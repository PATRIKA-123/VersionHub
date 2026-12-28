import { createAvatar } from "@dicebear/core";
import * as collection from "@dicebear/collection";

/**
 * Clearly separated frontend-only mock data for collaboration modules and UI
 * surfaces that do not yet have dedicated backend endpoints.
 */

export const AVATAR_3D_PRESETS = [
  {
    id: "cyber-coder",
    label: "Cyber Coder #01",
    style: "avataaars",
    seed: "cyber-coder-vh-01",
    bg: "from-violet-600/40 via-indigo-600/30 to-sky-500/30",
    ring: "from-violet-500 via-fuchsia-400 to-sky-400",
    badge: "Kernel",
  },
  {
    id: "neon-architect",
    label: "Neon Architect #02",
    style: "botttsNeutral",
    seed: "neon-architect-vh-02",
    bg: "from-sky-500/35 via-cyan-500/25 to-violet-600/35",
    ring: "from-sky-400 via-violet-500 to-emerald-400",
    badge: "Systems",
  },
  {
    id: "orbit-dev",
    label: "Orbit Dev #03",
    style: "lorelei",
    seed: "orbit-dev-vh-03",
    bg: "from-fuchsia-600/35 via-violet-600/30 to-indigo-500/30",
    ring: "from-fuchsia-400 via-violet-500 to-sky-400",
    badge: "Frontend",
  },
  {
    id: "quantum-bot",
    label: "Quantum Bot #04",
    style: "bottts",
    seed: "quantum-bot-vh-04",
    bg: "from-emerald-500/30 via-teal-500/25 to-sky-500/30",
    ring: "from-emerald-400 via-sky-400 to-violet-500",
    badge: "CLI",
  },
  {
    id: "studio-builder",
    label: "Studio Builder #05",
    style: "notionists",
    seed: "studio-builder-vh-05",
    bg: "from-amber-500/30 via-violet-600/30 to-sky-500/25",
    ring: "from-amber-400 via-fuchsia-400 to-violet-500",
    badge: "Maintainer",
  },
  {
    id: "pixel-pilot",
    label: "Pixel Pilot #06",
    style: "pixelArt",
    seed: "pixel-pilot-vh-06",
    bg: "from-indigo-600/35 via-violet-600/30 to-emerald-500/25",
    ring: "from-indigo-400 via-sky-400 to-emerald-400",
    badge: "Engine",
  },
  {
    id: "synth-explorer",
    label: "Synth Explorer #07",
    style: "thumbs",
    seed: "synth-explorer-vh-07",
    bg: "from-violet-600/35 via-purple-500/30 to-pink-500/30",
    ring: "from-violet-400 via-pink-400 to-sky-400",
    badge: "Reviewer",
  },
  {
    id: "void-runner",
    label: "Void Runner #08",
    style: "funEmoji",
    seed: "void-runner-vh-08",
    bg: "from-sky-600/35 via-blue-600/25 to-violet-600/35",
    ring: "from-sky-400 via-indigo-400 to-violet-500",
    badge: "Core",
  },
];

export function buildAvatarDataUri(styleKey = "avataaars", seed = "versionhub") {
  const styleMod = collection[styleKey] || collection.avataaars;
  try {
    return createAvatar(styleMod, {
      seed,
      radius: 18,
    }).toDataUri();
  } catch {
    return "";
  }
}

export const MOCK_NOTIFICATIONS = [
  {
    id: "notif-1",
    title: "Fast-forward check passed",
    detail: "main branch SHA-256 object integrity verified",
    time: "12m ago",
    unread: true,
    type: "integrity",
  },
  {
    id: "notif-2",
    title: "Review comment on feat/auth",
    detail: "Suggested adding PAT expiration hint in CLI login",
    time: "2h ago",
    unread: true,
    type: "review",
  },
  {
    id: "notif-3",
    title: "Welcome to VersionHub",
    detail: "Generate a Personal Access Token to push with vh CLI",
    time: "1d ago",
    unread: false,
    type: "system",
  },
];

export const MOCK_ACTIVITY_FEED = [
  {
    id: "act-1",
    action: "Verified SHA-256 object store",
    target: "core-engine",
    branch: "main",
    time: "25m ago",
    type: "integrity",
  },
  {
    id: "act-2",
    action: "Created feature branch",
    target: "feat/3d-avatars",
    branch: "feat/3d-avatars",
    time: "3h ago",
    type: "branch",
  },
  {
    id: "act-3",
    action: "Opened merge review #14",
    target: "OAuth session hardening",
    branch: "main",
    time: "1d ago",
    type: "review",
  },
];

export const MOCK_ISSUES = [
  {
    id: 42,
    title: "Add progress indicator for large object pack pushes in vh CLI",
    status: "OPEN",
    labels: ["enhancement", "cli"],
    author: "patrika",
    commentsCount: 3,
    createdAt: "2 hours ago",
    body: "When pushing repositories with >500 blobs, printing a percentage counter in the terminal improves feedback.",
    comments: [
      {
        id: "ic-1",
        author: "alex-dev",
        time: "1 hour ago",
        text: "We can stream object counts right before the fetch POST in vh.js.",
      },
    ],
  },
  {
    id: 39,
    title: "Support markdown syntax highlighting in README preview",
    status: "OPEN",
    labels: ["ui", "explorer"],
    author: "maya-codes",
    commentsCount: 2,
    createdAt: "1 day ago",
    body: "Code fences inside README.md should render inside styled dark code blocks with a copy button.",
    comments: [],
  },
  {
    id: 34,
    title: "Enforce fast-forward ancestor validation on branch push",
    status: "CLOSED",
    labels: ["engine", "security"],
    author: "patrika",
    commentsCount: 5,
    createdAt: "4 days ago",
    body: "Ensure non-fast-forward pushes are rejected cleanly unless explicitly forced.",
    comments: [],
  },
];

export const MOCK_DISCUSSIONS = [
  {
    id: 18,
    category: "Architecture",
    title: "RFC: Deterministic three-way merge conflict markers in JS engine",
    author: "patrika",
    createdAt: "3 hours ago",
    upvotes: 14,
    pinned: true,
    body: "Let's align on how the JavaScript VCS engine should emit conflict hunks when two branches modify overlapping line ranges.",
    replies: [
      {
        id: "dr-1",
        author: "sam-sys",
        time: "2 hours ago",
        text: "Standard 3-way markers with base-commit hash in the separator header make automated tooling much easier.",
      },
      {
        id: "dr-2",
        author: "maya-codes",
        time: "45 mins ago",
        text: "Agreed — and the web Merge Room can parse those markers into side-by-side resolution cards.",
      },
    ],
  },
  {
    id: 15,
    category: "Show & Tell",
    title: "Share your custom 3D developer avatar & workspace setup",
    author: "alex-dev",
    createdAt: "2 days ago",
    upvotes: 9,
    pinned: false,
    body: "Drop your favorite 3D persona preset and terminal theme for VersionHub!",
    replies: [],
  },
  {
    id: 11,
    category: "Q&A",
    title: "How to rotate Personal Access Tokens without breaking CI scripts?",
    author: "dev-ops",
    createdAt: "5 days ago",
    upvotes: 6,
    pinned: false,
    body: "Generate a second token under Settings -> Developer Tokens, update your CI secret, then revoke the old token.",
    replies: [],
  },
];

export const MOCK_EXPLORE_REPOS = [
  {
    id: "exp-1",
    owner: { username: "versionhub" },
    slug: "vh-engine-js",
    name: "vh-engine-js",
    description: "Content-addressed SHA-256 object store, tree builder, and branch ref manager in pure JavaScript.",
    isPublic: true,
    defaultBranch: "main",
    stars: 412,
    language: "JavaScript",
  },
  {
    id: "exp-2",
    owner: { username: "patrika" },
    slug: "merge-room-ui",
    name: "merge-room-ui",
    description: "Interactive code review, unified/split diff viewer, and conflict resolution workspace.",
    isPublic: true,
    defaultBranch: "main",
    stars: 289,
    language: "React",
  },
  {
    id: "exp-3",
    owner: { username: "sam-sys" },
    slug: "fsck-verifier",
    name: "fsck-verifier",
    description: "Zero-dependency integrity auditing CLI for verifying local and remote VersionHub object graphs.",
    isPublic: true,
    defaultBranch: "main",
    stars: 164,
    language: "Node.js",
  },
];

export const MOCK_TECH_STACK = [
  "JavaScript",
  "React 19",
  "Node.js",
  "PostgreSQL",
  "Tailwind CSS",
  "SHA-256 VCS",
];
