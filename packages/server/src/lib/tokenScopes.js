// What a Personal Access Token may do on the REST API.
// Returns an error message, or null when the request is allowed.
export function tokenDenial(method, url, scopes = []) {
  // Express matches routes ignoring case, so compare in lower case
  const path = url.split("?")[0].toLowerCase().replace(/\/+$/, "");
  const isRead = method === "GET" || method === "HEAD";

  // Account settings and tokens need a logged-in browser session
  if (path.startsWith("/api/tokens") || (path.startsWith("/api/auth") && !(isRead && path === "/api/auth/me"))) {
    return "This action needs a browser login, not an access token";
  }

  if (path.startsWith("/api/orgs") && !isRead) {
    return scopes.includes("admin:org") ? null : "Access token is missing required scope 'admin:org'";
  }

  const needed = isRead ? "repo:read" : "repo:write";
  const allowed = scopes.includes(needed) || (isRead && scopes.includes("repo:write"));
  return allowed ? null : `Access token is missing required scope '${needed}'`;
}
