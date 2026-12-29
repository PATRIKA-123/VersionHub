// True only when Google issued this access token to our own app
export function isOurGoogleToken(info, clientId) {
  return Boolean(clientId) && info?.aud === clientId;
}

// False when the session was created before the account revoked old sessions
export function isSessionCurrent(payload, sessionsValidFrom) {
  if (!sessionsValidFrom) return true;
  return payload.iat >= Math.floor(new Date(sessionsValidFrom).getTime() / 1000);
}
