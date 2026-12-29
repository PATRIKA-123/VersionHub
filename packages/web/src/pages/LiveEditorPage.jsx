import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import * as Y from "yjs";
import { MonacoBinding } from "y-monaco";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from "y-protocols/awareness";

loader.config({ monaco });
import {
  ArrowLeft,
  Save,
  Users,
  Radio,
  AlertCircle,
  CheckCircle2,
  GitBranch,
} from "lucide-react";
import { editorApi } from "../lib/api";
import { getSocket } from "../lib/socket";
import { Avatar } from "../components/ui/DesignSystem";

function detectLanguage(filePath = "") {
  const ext = filePath.split(".").pop()?.toLowerCase();
  const map = {
    js: "javascript",
    jsx: "javascript",
    mjs: "javascript",
    ts: "typescript",
    tsx: "typescript",
    json: "json",
    md: "markdown",
    css: "css",
    html: "html",
    py: "python",
    sql: "sql",
    yml: "yaml",
    yaml: "yaml",
    sh: "shell",
    prisma: "plaintext",
  };
  return map[ext] || "plaintext";
}

function uint8ToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToUint8(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export default function LiveEditorPage() {
  const { owner = "", repo = "", branch = "main", "*": wildcardPath = "" } = useParams();
  const filePath = wildcardPath || "README.md";
  const navigate = useNavigate();
  const { repository = null, currentUser = null, refreshRepo } = useOutletContext() || {};

  const [editorReady, setEditorReady] = useState(false);
  const [connected, setConnected] = useState(false);
  const [canWrite, setCanWrite] = useState(false);
  const [members, setMembers] = useState([]);
  const [commitMsg, setCommitMsg] = useState(`Update ${filePath}`);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const editorRef = useRef(null);
  const yDocRef = useRef(null);
  const bindingRef = useRef(null);
  const awarenessRef = useRef(null);

  useEffect(() => {
    if (!editorReady || !editorRef.current || !owner || !repo || !branch || !filePath) {
      return;
    }

    const socket = getSocket();
    const yDoc = new Y.Doc();
    const awareness = new Awareness(yDoc);
    yDocRef.current = yDoc;
    awarenessRef.current = awareness;

    if (currentUser) {
      awareness.setLocalStateField("user", {
        name: currentUser.displayName || currentUser.username,
        color: `hsl(${yDoc.clientID % 360} 85% 65%)`,
      });
    }

    // y-monaco tags each remote cursor with the client ID, so colour them by ID
    const cursorStyle = document.createElement("style");
    document.head.appendChild(cursorStyle);
    const paintCursors = () => {
      cursorStyle.textContent = [...awareness.getStates().keys()]
        .filter((id) => id !== yDoc.clientID)
        .map((id) => {
          const hue = Number(id) % 360;
          return `.yRemoteSelection-${Number(id)}{background:hsl(${hue} 85% 65% / .25)}` +
            `.yRemoteSelectionHead-${Number(id)}{border-color:hsl(${hue} 85% 65%)}`;
        })
        .join("");
    };
    awareness.on("change", paintCursors);

    let cancelled = false;
    const onDocUpdate = (update, origin) => {
      if (origin === "remote") return;
      socket.emit("editor:update", {
        owner,
        repo,
        repoId: repository?.id,
        branch,
        filePath,
        update: uint8ToBase64(update),
      });
    };
    const onAwarenessUpdate = ({ added, updated, removed }, origin) => {
      if (origin === "remote") return;
      const changed = added.concat(updated, removed);
      if (changed.length === 0) return;
      const encoded = encodeAwarenessUpdate(awareness, changed);
      socket.emit("editor:awareness", {
        branch,
        filePath,
        awareness: uint8ToBase64(encoded),
      });
    };

    yDoc.on("update", onDocUpdate);
    awareness.on("update", onAwarenessUpdate);

    socket.emit("editor:join", { owner, repo, branch, filePath }, (ack) => {
      if (cancelled) return;
      if (ack?.error) {
        setError(ack.error);
        return;
      }
      setConnected(true);
      setCanWrite(Boolean(ack.canWrite));
      setMembers(ack.members ?? []);
      if (ack.state) {
        Y.applyUpdate(yDoc, base64ToUint8(ack.state), "remote");
      }

      const model = editorRef.current?.getModel();
      if (model && !bindingRef.current) {
        bindingRef.current = new MonacoBinding(
          yDoc.getText("content"),
          model,
          new Set([editorRef.current]),
          awareness
        );
      }
    });

    const onRemoteUpdate = (payload) => {
      if (payload?.filePath !== filePath || payload?.branch !== branch) return;
      Y.applyUpdate(yDoc, base64ToUint8(payload.update), "remote");
    };
    const onRemoteAwareness = (payload) => {
      if (payload?.filePath !== filePath || payload?.branch !== branch) return;
      applyAwarenessUpdate(awareness, base64ToUint8(payload.awareness), "remote");
    };
    const onPresence = (list) => setMembers(Array.isArray(list) ? list : []);
    const onCommitted = (payload) => {
      if (payload?.filePath !== filePath) return;
      setNotice(`Committed ${payload.commitHash?.slice(0, 7) || ""} live to ${branch}`);
      refreshRepo?.();
    };

    socket.on("editor:update", onRemoteUpdate);
    socket.on("editor:awareness", onRemoteAwareness);
    socket.on("editor:presence", onPresence);
    socket.on("editor:committed", onCommitted);

    return () => {
      cancelled = true;
      socket.emit("editor:leave", { branch, filePath });
      socket.off("editor:update", onRemoteUpdate);
      socket.off("editor:awareness", onRemoteAwareness);
      socket.off("editor:presence", onPresence);
      socket.off("editor:committed", onCommitted);
      yDoc.off("update", onDocUpdate);
      awareness.off("update", onAwarenessUpdate);
      awareness.off("change", paintCursors);
      cursorStyle.remove();
      bindingRef.current?.destroy();
      bindingRef.current = null;
      awareness.destroy();
      yDoc.destroy();
      setConnected(false);
    };
  }, [branch, currentUser, editorReady, filePath, owner, refreshRepo, repo, repository?.id]);

  const handleCommit = async (e) => {
    e.preventDefault();
    const content = yDocRef.current?.getText("content").toString() ?? "";
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { data } = await editorApi.commitFile(owner, repo, {
        branch,
        path: filePath,
        content,
        message: commitMsg.trim() || `Update ${filePath}`,
      });
      setNotice(`Committed ${data.commitHash.slice(0, 7)} to ${branch}`);
      refreshRepo?.();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to commit changes.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <Link
            to={`/${owner}/${repo}`}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-violet-500/50 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Files
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 py-0.5 font-mono text-[11px] text-violet-300">
            <GitBranch className="h-3 w-3" />
            {branch}
          </span>
          <span className="truncate font-mono text-xs font-semibold text-white">
            {filePath}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
            <Radio className="h-3 w-3 animate-pulse" />
            {connected ? "Yjs live sync" : "Connecting..."}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Users className="h-3.5 w-3.5 text-slate-400" />
          <div className="flex -space-x-1.5">
            {members.map((m) => (
              <Avatar
                key={m.id || m.username}
                name={m.displayName || m.username}
                avatarUrl={m.avatarUrl || ""}
                size="sm"
              />
            ))}
          </div>
          <span className="text-[11px] text-slate-400">
            {members.length} editing
          </span>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => navigate(`/${owner}/${repo}/commits`)}
            className="font-semibold underline"
          >
            View commits
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-700/80 bg-[#1e1e1e] shadow-2xl">
        <Editor
          height="520px"
          language={detectLanguage(filePath)}
          theme="vs-dark"
          options={{
            readOnly: !canWrite,
            fontSize: 13,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            automaticLayout: true,
          }}
          onMount={(editor) => {
            editorRef.current = editor;
            setEditorReady(true);
          }}
        />
      </div>

      {canWrite ? (
        <form onSubmit={handleCommit} className="glass-panel flex flex-wrap items-center gap-3 rounded-2xl p-4">
          <input
            required
            value={commitMsg}
            onChange={(e) => setCommitMsg(e.target.value)}
            placeholder={`Update ${filePath}`}
            className="min-w-[220px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white outline-none focus:border-violet-500"
          />
          <button
            type="submit"
            disabled={saving}
            className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Committing..." : `Commit to ${branch}`}
          </button>
        </form>
      ) : (
        <p className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-2.5 text-xs text-slate-400">
          Read-only preview. Sign in as the repository owner or a collaborator with WRITE permission to edit collaboratively and commit.
        </p>
      )}
    </div>
  );
}
