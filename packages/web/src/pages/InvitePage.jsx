import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";

export default function InvitePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get(`/invites/${id}`)
      .then((res) => setInvite(res.data))
      .catch((err) => setError(err.response?.data?.error || "Failed to load invite."));
  }, [id]);

  const accept = async () => {
    try {
      const { data } = await api.post(`/invites/${id}/accept`);
      navigate(`/${data.owner}/${data.repo}`);
    } catch (err) {
      setError(err.response?.data?.error || "Failed to accept invite.");
    }
  };

  const decline = async () => {
    try {
      await api.delete(`/invites/${id}`);
      navigate("/dashboard");
    } catch (err) {
      setError(err.response?.data?.error || "Failed to decline invite.");
    }
  };

  if (error) return <p role="alert" className="p-8 text-rose-300">{error}</p>;
  if (!invite) return <p className="p-8 text-slate-400">Loading invite...</p>;

  return (
    <div className="glass-panel mx-auto mt-10 max-w-md rounded-2xl p-6 text-center">
      <p className="text-slate-200">
        You are invited to <strong>{invite.owner}/{invite.repo}</strong> with {invite.role} access.
      </p>
      <div className="mt-5 flex justify-center gap-3">
        <button onClick={accept} className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white">
          Accept
        </button>
        <button onClick={decline} className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300">
          Decline
        </button>
      </div>
    </div>
  );
}
