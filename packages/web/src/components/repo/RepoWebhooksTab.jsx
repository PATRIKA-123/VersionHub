import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Webhook,
  Plus,
  Trash2,
  Send,
  RotateCw,
  CheckCircle2,
  XCircle,
  AlertCircle,
} from "lucide-react";
import { repoApi } from "../../lib/api";
import { EmptyState } from "../ui/DesignSystem";

const ALL_EVENTS = ["push", "review.opened", "review.merged", "issue.opened", "star.changed"];

export default function RepoWebhooksTab() {
  const { owner = "", repo = "" } = useParams();
  const [hooks, setHooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [plainSecret, setPlainSecret] = useState("");
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState(["push", "review.merged"]);
  const [creating, setCreating] = useState(false);

  const loadHooks = useCallback(async () => {
    setError("");
    try {
      const { data } = await repoApi.webhooks(owner, repo);
      setHooks(data?.webhooks ?? []);
    } catch (err) {
      setError(err.response?.data?.error || "Only repository owners/admins can manage webhooks.");
    } finally {
      setLoading(false);
    }
  }, [owner, repo]);

  useEffect(() => {
    let active = true;
    repoApi
      .webhooks(owner, repo)
      .then(({ data }) => {
        if (!active) return;
        setHooks(data?.webhooks ?? []);
        setError("");
      })
      .catch((err) => {
        if (active) {
          setError(
            err.response?.data?.error ||
              "Only repository owners/admins can manage webhooks."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [owner, repo]);

  const toggleEvent = (ev) => {
    setEvents((prev) =>
      prev.includes(ev) ? prev.filter((item) => item !== ev) : [...prev, ev]
    );
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!url.trim()) return;
    setCreating(true);
    setError("");
    setPlainSecret("");
    try {
      const { data } = await repoApi.createWebhook(owner, repo, {
        url: url.trim(),
        events,
      });
      if (data?.plainSecret) setPlainSecret(data.plainSecret);
      setUrl("");
      loadHooks();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to create webhook.");
    } finally {
      setCreating(false);
    }
  };

  const handlePing = async (hookId) => {
    setError("");
    try {
      await repoApi.pingWebhook(owner, repo, hookId);
      loadHooks();
    } catch (err) {
      setError(err.response?.data?.error || "Ping failed.");
    }
  };

  const handleRedeliver = async (hookId, deliveryId) => {
    setError("");
    try {
      await repoApi.redeliverWebhook(owner, repo, hookId, deliveryId);
      loadHooks();
    } catch (err) {
      setError(err.response?.data?.error || "Redelivery failed.");
    }
  };

  const handleDelete = async (hookId) => {
    setError("");
    try {
      await repoApi.deleteWebhook(owner, repo, hookId);
      loadHooks();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to delete webhook.");
    }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleCreate} className="glass-panel space-y-4 rounded-2xl p-5">
        <div>
          <h2 className="text-sm font-bold text-white">Add outbound webhook</h2>
          <p className="text-xs text-slate-400">
            Signed with HMAC-SHA256 (<code className="font-mono text-violet-300">X-VersionHub-Signature-256</code>).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="url"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/webhooks/versionhub"
            className="min-w-[240px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white outline-none focus:border-violet-500"
          />
          <button
            type="submit"
            disabled={creating}
            className="btn-light inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Add webhook
          </button>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {ALL_EVENTS.map((ev) => (
            <label
              key={ev}
              className={`cursor-pointer rounded-lg border px-2.5 py-1 font-mono text-[11px] transition ${
                events.includes(ev)
                  ? "border-violet-500/50 bg-violet-500/15 text-violet-200"
                  : "border-slate-700 bg-slate-900 text-slate-400"
              }`}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={events.includes(ev)}
                onChange={() => toggleEvent(ev)}
              />
              {ev}
            </label>
          ))}
        </div>

        {plainSecret && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            Save this signing secret (shown once):{" "}
            <code className="font-mono font-bold text-white">{plainSecret}</code>
          </div>
        )}
      </form>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {loading ? (
        <div className="glass-panel rounded-2xl p-8 text-center text-xs text-slate-400">
          Loading webhooks...
        </div>
      ) : hooks.length === 0 ? (
        <EmptyState
          icon={Webhook}
          title="No webhooks configured"
          description="Register an HTTP endpoint above to receive live signed push, PR, issue, and star events."
        />
      ) : (
        <div className="space-y-4">
          {hooks.map((hook) => (
            <div key={hook.id} className="glass-panel space-y-3 rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs font-semibold text-white">
                    {hook.url}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {hook.events.map((ev) => (
                      <span
                        key={ev}
                        className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300"
                      >
                        {ev}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePing(hook.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-500/50"
                  >
                    <Send className="h-3 w-3" />
                    Ping
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(hook.id)}
                    className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {(hook.deliveries ?? []).length > 0 && (
                <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-[#060911]">
                  {hook.deliveries.map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[11px]"
                    >
                      <span className="flex items-center gap-2">
                        {d.success ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-rose-400" />
                        )}
                        <span className="font-mono text-slate-200">{d.event}</span>
                        <span className="text-slate-500">HTTP {d.statusCode ?? "ERR"}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRedeliver(hook.id, d.id)}
                        className="inline-flex items-center gap-1 text-violet-400 hover:underline"
                      >
                        <RotateCw className="h-3 w-3" />
                        Redeliver
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
