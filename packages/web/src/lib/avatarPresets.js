import { createAvatar } from "@dicebear/core";
import * as collection from "@dicebear/collection";

/**
 * Static UI preset metadata for generating DiceBear SVG avatars.
 * Contains zero mock records or fake backend data.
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
    return createAvatar(styleMod, { seed, radius: 18 }).toDataUri();
  } catch {
    return "";
  }
}
