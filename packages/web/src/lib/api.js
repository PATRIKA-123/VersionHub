import axios from "axios";

const envBase = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
const apiBase = envBase ? `${envBase}/api` : "/api";

export const api = axios.create({
  baseURL: apiBase,
  withCredentials: true,
});

// Auth, 2FA & Email Verification / Password Reset
export const authApi = {
  me: () => api.get("/auth/me"),
  login: (data) => api.post("/auth/login", data),
  verifyTwoFactorLogin: (challengeToken, code) =>
    api.post("/auth/2fa/login-verify", { challengeToken, code }),
  setupTwoFactor: () => api.post("/auth/2fa/setup"),
  enableTwoFactor: (code) => api.post("/auth/2fa/enable", { code }),
  disableTwoFactor: (data) => api.post("/auth/2fa/disable", data),
  forgotPassword: (email) => api.post("/auth/forgot-password", { email }),
  resetPassword: (token, password) =>
    api.post("/auth/reset-password", { token, password }),
  sendVerificationEmail: () => api.post("/auth/verify-email/send"),
  confirmVerificationEmail: (token) =>
    api.post("/auth/verify-email/confirm", { token }),
  register: (data) => api.post("/auth/register", data),
  google: (payload) =>
    api.post(
      "/auth/google",
      typeof payload === "string" ? { accessToken: payload } : payload
    ),
  updateProfile: (data) => api.patch("/auth/profile", data),
  updatePreferences: (data) => api.patch("/auth/preferences", data),
  logout: () => api.post("/auth/logout"),
};

// Organizations & Teams
export const orgApi = {
  list: () => api.get("/orgs"),
  create: (data) => api.post("/orgs", data),
  get: (slug) => api.get(`/orgs/${encodeURIComponent(slug)}`),
  update: (slug, data) => api.patch(`/orgs/${encodeURIComponent(slug)}`, data),
  addMember: (slug, data) =>
    api.post(`/orgs/${encodeURIComponent(slug)}/members`, data),
  removeMember: (slug, username) =>
    api.delete(`/orgs/${encodeURIComponent(slug)}/members/${encodeURIComponent(username)}`),
  createTeam: (slug, data) =>
    api.post(`/orgs/${encodeURIComponent(slug)}/teams`, data),
  addTeamMember: (slug, teamId, username) =>
    api.post(`/orgs/${encodeURIComponent(slug)}/teams/${teamId}/members`, { username }),
  deleteTeam: (slug, teamId) =>
    api.delete(`/orgs/${encodeURIComponent(slug)}/teams/${teamId}`),
  createRepo: (slug, data) =>
    api.post(`/orgs/${encodeURIComponent(slug)}/repos`, data),
};

// Users & Public Profiles
export const userApi = {
  contributions: (username) =>
    api.get(`/users/${encodeURIComponent(username)}/contributions`),
  repos: (username) => api.get(`/users/${encodeURIComponent(username)}/repos`),
};

// Global Search
export const searchApi = {
  query: (q, type = "all") => api.get("/search", { params: { q, type } }),
};

// Workspace (notifications, explore, activity, global collab feeds)
export const workspaceApi = {
  notifications: () => api.get("/notifications"),
  markNotificationRead: (id) => api.patch(`/notifications/${id}/read`),
  markAllNotificationsRead: () => api.patch("/notifications/read-all"),
  explore: () => api.get("/explore"),
  activity: () => api.get("/activity"),
  pulls: (status) =>
    api.get("/pulls", { params: status ? { status } : undefined }),
  issues: (status) =>
    api.get("/issues", { params: status ? { status } : undefined }),
  discussions: () => api.get("/discussions"),
};

// Repos, Forks, Explorer, Stars, Protection, Webhooks, CI & Archives
export const repoApi = {
  list: () => api.get("/repos"),
  create: (data) => api.post("/repos", data),
  get: (owner, repo) => api.get(`/repos/${owner}/${repo}`),
  update: (owner, repo, data) => api.patch(`/repos/${owner}/${repo}`, data),
  remove: (owner, repo) => api.delete(`/repos/${owner}/${repo}`),
  toggleStar: (owner, repo) => api.post(`/repos/${owner}/${repo}/star`),
  setWatch: (owner, repo, mode) =>
    api.put(`/repos/${owner}/${repo}/watch`, { mode }),
  fork: (owner, repo, data) => api.post(`/repos/${owner}/${repo}/fork`, data),
  forks: (owner, repo) => api.get(`/repos/${owner}/${repo}/forks`),
  archiveUrl: (owner, repo, branch, format = "zip") =>
    `${apiBase}/repos/${owner}/${repo}/archive/${encodeURIComponent(branch)}?format=${format}`,
  branches: (owner, repo) => api.get(`/repos/${owner}/${repo}/branches`),
  createBranch: (owner, repo, data) =>
    api.post(`/repos/${owner}/${repo}/branches`, data),
  protections: (owner, repo) => api.get(`/repos/${owner}/${repo}/protections`),
  saveProtection: (owner, repo, data) =>
    api.post(`/repos/${owner}/${repo}/protections`, data),
  deleteProtection: (owner, repo, ruleId) =>
    api.delete(`/repos/${owner}/${repo}/protections/${ruleId}`),
  webhooks: (owner, repo) => api.get(`/repos/${owner}/${repo}/webhooks`),
  createWebhook: (owner, repo, data) =>
    api.post(`/repos/${owner}/${repo}/webhooks`, data),
  deleteWebhook: (owner, repo, hookId) =>
    api.delete(`/repos/${owner}/${repo}/webhooks/${hookId}`),
  pingWebhook: (owner, repo, hookId) =>
    api.post(`/repos/${owner}/${repo}/webhooks/${hookId}/ping`),
  redeliverWebhook: (owner, repo, hookId, deliveryId) =>
    api.post(`/repos/${owner}/${repo}/webhooks/${hookId}/deliveries/${deliveryId}/redeliver`),
  runs: (owner, repo) => api.get(`/repos/${owner}/${repo}/runs`),
  triggerRun: (owner, repo, data) =>
    api.post(`/repos/${owner}/${repo}/runs`, data),
  statuses: (owner, repo, hash) =>
    api.get(`/repos/${owner}/${repo}/statuses/${hash}`),
  setStatus: (owner, repo, hash, data) =>
    api.post(`/repos/${owner}/${repo}/statuses/${hash}`, data),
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

// Live Editor
export const editorApi = {
  readFile: (owner, repo, branch, path) =>
    api.get(`/repos/${owner}/${repo}/editor/file`, { params: { branch, path } }),
  commitFile: (owner, repo, data) =>
    api.post(`/repos/${owner}/${repo}/editor/commit`, data),
};

// Commits & Contributions
export const commitApi = {
  list: (owner, repo, branch) =>
    api.get(`/repos/${owner}/${repo}/commits`, {
      params: branch ? { branch } : undefined,
    }),
  details: (owner, repo, hash) =>
    api.get(`/repos/${owner}/${repo}/commit/${hash}`),
  addComment: (owner, repo, hash, data) =>
    api.post(`/repos/${owner}/${repo}/commit/${hash}/comments`, data),
  contributions: (username) =>
    api.get(`/users/${encodeURIComponent(username)}/contributions`),
};

// Code Reviews / Pull Requests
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
  resolveComment: (owner, repo, reviewId, commentId, resolved) =>
    api.patch(
      `/repos/${owner}/${repo}/reviews/${reviewId}/comments/${commentId}/resolve`,
      { resolved }
    ),
  submitDecision: (owner, repo, reviewId, data) =>
    api.post(`/repos/${owner}/${repo}/reviews/${reviewId}/decisions`, data),
  setStatus: (owner, repo, reviewId, status) =>
    api.patch(`/repos/${owner}/${repo}/reviews/${reviewId}/status`, { status }),
  merge: (owner, repo, reviewId, strategy = "merge") =>
    api.post(`/repos/${owner}/${repo}/reviews/${reviewId}/merge`, { strategy }),
};

// Issues
export const issueApi = {
  list: (owner, repo, status) =>
    api.get(`/repos/${owner}/${repo}/issues`, {
      params: status ? { status } : undefined,
    }),
  create: (owner, repo, data) =>
    api.post(`/repos/${owner}/${repo}/issues`, data),
  setStatus: (owner, repo, issueId, status) =>
    api.patch(`/repos/${owner}/${repo}/issues/${issueId}`, { status }),
  addComment: (owner, repo, issueId, data) =>
    api.post(`/repos/${owner}/${repo}/issues/${issueId}/comments`, data),
};

// Discussions
export const discussionApi = {
  list: (owner, repo, category) =>
    api.get(`/repos/${owner}/${repo}/discussions`, {
      params: category ? { category } : undefined,
    }),
  create: (owner, repo, data) =>
    api.post(`/repos/${owner}/${repo}/discussions`, data),
  addReply: (owner, repo, discussionId, data) =>
    api.post(`/repos/${owner}/${repo}/discussions/${discussionId}/replies`, data),
  toggleUpvote: (owner, repo, discussionId) =>
    api.post(`/repos/${owner}/${repo}/discussions/${discussionId}/upvote`),
};

// Scoped / Expiring Personal Access Tokens
export const tokenApi = {
  list: () => api.get("/tokens"),
  create: (payload) =>
    api.post("/tokens", typeof payload === "string" ? { name: payload } : payload),
  revoke: (id) => api.delete(`/tokens/${id}`),
};
