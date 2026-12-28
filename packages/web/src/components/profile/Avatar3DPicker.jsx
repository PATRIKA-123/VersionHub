import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Sparkles, Shuffle, Check, X, Box } from "lucide-react";
import { AVATAR_3D_PRESETS, buildAvatarDataUri } from "../../lib/avatarPresets";

export default function Avatar3DPicker({
  isOpen,
  currentAvatarUrl = "",
  username = "developer",
  onClose,
  onSave,
  saving = false,
}) {
  const [selectedPreset, setSelectedPreset] = useState(AVATAR_3D_PRESETS[0]);
  const [customSeed, setCustomSeed] = useState("");
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const activeSeed = customSeed || selectedPreset.seed || username;
  const previewUri = useMemo(
    () => buildAvatarDataUri(selectedPreset.style, activeSeed),
    [selectedPreset.style, activeSeed]
  );

  if (!isOpen) return null;

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -y * 16, ry: x * 18 });
  };

  const handleRandomize = () => {
    const randomPreset =
      AVATAR_3D_PRESETS[Math.floor(Math.random() * AVATAR_3D_PRESETS.length)];
    setSelectedPreset(randomPreset);
    setCustomSeed(`${randomPreset.id}-${Math.random().toString(36).slice(2, 7)}`);
  };

  const handleSave = () => {
    if (previewUri) {
      onSave?.(previewUri, selectedPreset);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl overflow-hidden rounded-3xl border border-slate-700/70 bg-[#0d1322]/95 shadow-2xl shadow-violet-950/50"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800/80 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-600/20 text-violet-400 ring-1 ring-violet-500/30">
              <Box className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                3D Developer Avatar Studio
              </h2>
              <p className="text-[11px] text-slate-400">
                Pick a stylized 3D persona or randomize a unique seed for your profile.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close avatar picker"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid gap-6 p-6 md:grid-cols-[260px_minmax(0,1fr)]">
          {/* Interactive 3D Stage */}
          <div
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
            className="relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-b from-slate-900/90 to-slate-950 p-6"
            style={{ perspective: "800px" }}
          >
            <div
              className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${selectedPreset.bg} opacity-60 blur-2xl`}
            />

            <motion.div
              animate={{
                rotateX: tilt.rx,
                rotateY: tilt.ry,
                y: [0, -6, 0],
              }}
              transition={{
                y: { repeat: Infinity, duration: 3.6, ease: "easeInOut" },
                rotateX: { type: "spring", stiffness: 220, damping: 18 },
                rotateY: { type: "spring", stiffness: 220, damping: 18 },
              }}
              className="relative z-10 flex flex-col items-center"
              style={{ transformStyle: "preserve-3d" }}
            >
              <div
                className={`rounded-[2rem] bg-gradient-to-tr ${selectedPreset.ring} p-[3px] shadow-2xl shadow-violet-600/30`}
              >
                <div className="h-36 w-36 overflow-hidden rounded-[1.85rem] bg-slate-900">
                  {previewUri ? (
                    <img
                      src={previewUri}
                      alt={selectedPreset.label}
                      className="h-full w-full object-cover"
                    />
                  ) : currentAvatarUrl ? (
                    <img
                      src={currentAvatarUrl}
                      alt={username}
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>
              </div>

              {/* 3D Glowing Pedestal */}
              <div className="mt-5 h-3 w-32 rounded-full bg-gradient-to-r from-violet-500/40 via-sky-400/60 to-violet-500/40 blur-[3px]" />
              <div className=" -mt-2 h-1.5 w-24 rounded-full border border-sky-400/50 bg-sky-400/20" />
            </motion.div>

            <div className="relative z-10 mt-5 text-center">
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-violet-300">
                <Sparkles className="h-3 w-3" />
                {selectedPreset.badge}
              </span>
              <p className="mt-2 text-xs font-semibold text-slate-100">
                {selectedPreset.label}
              </p>
              <p className="font-mono text-[10px] text-slate-400">
                seed: {activeSeed.slice(0, 18)}
              </p>
            </div>
          </div>

          {/* Preset Grid */}
          <div className="flex flex-col justify-between space-y-4">
            <div>
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Select 3D Persona
                </span>
                <button
                  type="button"
                  onClick={handleRandomize}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-violet-500/60 hover:text-white"
                >
                  <Shuffle className="h-3.5 w-3.5 text-sky-400" />
                  Randomize
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {AVATAR_3D_PRESETS.map((preset) => {
                  const isSelected = selectedPreset.id === preset.id && !customSeed;
                  const thumbUri = buildAvatarDataUri(preset.style, preset.seed);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setSelectedPreset(preset);
                        setCustomSeed("");
                      }}
                      className={`group relative flex flex-col items-center rounded-2xl border p-2.5 transition ${
                        isSelected
                          ? "border-violet-500 bg-violet-600/15 shadow-lg shadow-violet-600/15"
                          : "border-slate-800 bg-slate-900/70 hover:border-slate-700 hover:bg-slate-800/70"
                      }`}
                    >
                      <div className="h-14 w-14 overflow-hidden rounded-xl bg-slate-950 ring-1 ring-white/10 transition group-hover:scale-105">
                        {thumbUri && (
                          <img
                            src={thumbUri}
                            alt={preset.label}
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <span className="mt-2 truncate w-full text-center text-[11px] font-medium text-slate-200">
                        {preset.label.split(" #")[0]}
                      </span>
                      {isSelected && (
                        <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-violet-600 text-white">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-800/80 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 transition hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110 disabled:opacity-60"
              >
                <Check className="h-3.5 w-3.5" />
                {saving ? "Saving avatar..." : "Save 3D Avatar"}
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
