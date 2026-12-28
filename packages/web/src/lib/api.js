import axios from "axios";

const envBase = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

export const api = axios.create({
  baseURL: envBase ? `${envBase}/api` : "/api",
  withCredentials: true,
});

// Auth
export const authApi = {
  me: () => api.get("/auth/me"),
  login: (data) => api.post("/auth/login", data),
  register: (data) => api.post("/auth/register", data),
  google: (payload) =>
    api.post(
      "/auth/google",
      typeof payload === "string" ? { accessToken: payload } : payload
    ),
  updateProfile: (data) => api.patch("/auth/profile", data),
  logout: () => api.post("/auth/logout"),
};

// Users & Public Profiles
export const userApi = {
  contributions: (username) =>
    api.get(`/users/${encodeURIComponent(username)}/contributions`),
  repos: (username) => api.get(`/users/${encodeURIComponent(username)}/repos`),
};

// Repos & Explorer
export const repoApi = {
  list: () => api.get("/repos"),
  create: (data) => api.post("/repos", data),
  get: (owner, repo) => api.get(`/repos/${owner}/${repo}`),
  update: (owner, repo, data) => api.patch(`/repos/${owner}/${repo}`, data),
  remove: (owner, repo) => api.delete(`/repos/${owner}/${repo}`),
  branches: (owner, repo) => api.get(`/repos/${owner}/${repo}/branches`),
  createBranch: (owner, repo, data) =>
    api.post(`/repos/${owner}/${repo}/branches`, data),
  commits: (owner, repo, branch) =>
    api.get(`/repos/${owner}/${repo}/commits`, {
      params: branch ? { branch } : undefined,
    }),
  tree: (owner, repo, branch) =>
    api.get(`/repos/${owner}/${repo}/tree/${encodeURIComponent(branch)}`),
  blob: (owner, repo, hash) => api.get(`/repos/${owner}/${repo}/blob/${hash}`),
  integrity: (owner, repo) => api.get(`/repos/${owner}/${repo}/integrity`),
  collaborators: (owner, repo) =>
    api.get(`/repos/${owner}/${repo}/collaborators`),
  addCollaborator: (owner, repo, data) =>
    api.post(`/repos/${owner}/${repo}/collaborators`, data),
  removeCollaborator: (owner, repo, username) =>
    api.delete(`/repos/${owner}/${repo}/collaborators/${username}`),
};

// Commits & Contributions
export const commitApi = {
  list: (owner, repo, branch) =>
    api.get(`/repos/${owner}/${repo}/commits`, {
      params: branch ? { branch } : undefined,
    }),
  details: (owner, repo, hash) =>
    api.get(`/repos/${owner}/${repo}/commit/${hash}`),
  contributions: (username) =>
    api.get(`/users/${encodeURIComponent(username)}/contributions`),
};

// Code Reviews / Merge Requests
export const reviewApi = {
  list: (owner, repo, status) =>
    api.get(`/repos/${owner}/${repo}/reviews`, {
      params: status ? { status } : undefined,
    }),
  create: (owner, repo, data) =>
    api.post(`/repos/${owner}/${repo}/reviews`, data),
  get: (owner, repo, reviewId) =>
    api.get(`/repos/${owner}/${repo}/reviews/${reviewId}`),
  addComment: (owner, repo, reviewId, data) =>
    api.post(`/repos/${owner}/${repo}/reviews/${reviewId}/comments`, data),
  setStatus: (owner, repo, reviewId, status) =>
    api.patch(`/repos/${owner}/${repo}/reviews/${reviewId}/status`, { status }),
  merge: (owner, repo, reviewId) =>
    api.post(`/repos/${owner}/${repo}/reviews/${reviewId}/merge`),
};

// Personal Access Tokens
export const tokenApi = {
  list: () => api.get("/tokens"),
  create: (name) => api.post("/tokens", { name }),
  revoke: (id) => api.delete(`/tokens/${id}`),
};
