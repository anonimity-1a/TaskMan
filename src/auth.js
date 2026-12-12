import { apiBase } from "./apiBase.js";

const LEGACY_KEY = "taskman-session";
const LEGACY_KEYS = ["taskman-connection"];

const sessionKey = () => `taskman-session:${apiBase()}`;

const parseSession = (raw) => {
  try {
    const session = JSON.parse(raw ?? "");
    if (!session || typeof session.token !== "string" || !session.token) return null;
    if (!session.user || typeof session.user.id !== "string" || !session.user.id) return null;
    return session;
  } catch {
    return null;
  }
};

export const clearLegacyConnection = () => {
  for (const key of LEGACY_KEYS) localStorage.removeItem(key);
};

export const getSession = () => {
  const current = parseSession(localStorage.getItem(sessionKey()));
  if (current) return current;
  if (apiBase() === "/api") return parseSession(localStorage.getItem(LEGACY_KEY));
  return null;
};

export const saveSession = (session) => {
  clearLegacyConnection();
  localStorage.setItem(
    sessionKey(),
    JSON.stringify({
      token: session.token,
      user: {
        id: session.user.id,
        email: session.user.email,
        username: session.user.username,
      },
    }),
  );
};

export const clearSession = () => {
  localStorage.removeItem(sessionKey());
  if (apiBase() === "/api") localStorage.removeItem(LEGACY_KEY);
  clearLegacyConnection();
};
