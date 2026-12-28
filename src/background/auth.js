import { AUTH_URL, CLIENT_ID, SCOPES, TOKEN_URL } from "./config.js";

export class KeeptuneError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = (size) => base64url(crypto.getRandomValues(new Uint8Array(size)));

const load = async () => (await chrome.storage.local.get("session")).session ?? null;
const clear = () => chrome.storage.local.remove("session");

async function requestToken(params) {
  let response;
  try {
    response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: CLIENT_ID, ...params }),
    });
  } catch {
    throw new KeeptuneError("offline");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    // Only invalid_grant means the login is over. Other errors are temporary.
    throw new KeeptuneError(data.error === "invalid_grant" ? "login_expired" : "spotify_down");
  }
  return data;
}

async function store(data, previousRefresh) {
  const session = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? previousRefresh,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  };
  await chrome.storage.local.set({ session });
  return session.accessToken;
}

let loginInProgress = null;
export function login() {
  loginInProgress ??= runLogin().finally(() => (loginInProgress = null));
  return loginInProgress;
}

async function runLogin() {
  const verifier = random(64);
  const state = random(16);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const redirectUri = chrome.identity.getRedirectURL("callback");
  const url = `${AUTH_URL}?${new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: "code",
    redirect_uri: redirectUri,
    scope: SCOPES.join(" "),
    state,
    code_challenge_method: "S256",
    code_challenge: base64url(new Uint8Array(hash)),
  })}`;

  let result;
  try {
    result = await chrome.identity.launchWebAuthFlow({ url, interactive: true });
  } catch {
    throw new KeeptuneError("login_cancelled");
  }
  const answer = new URL(result ?? "about:blank").searchParams;
  if (answer.get("state") !== state || !answer.get("code")) throw new KeeptuneError("login_cancelled");

  return store(await requestToken({
    grant_type: "authorization_code",
    code: answer.get("code"),
    redirect_uri: redirectUri,
    code_verifier: verifier,
  }));
}

let refreshInProgress = null;
function refresh(refreshToken) {
  // Spotify can replace the refresh token, so two refreshes must not run together.
  refreshInProgress ??= requestToken({ grant_type: "refresh_token", refresh_token: refreshToken })
    .then((data) => store(data, refreshToken))
    .catch(async (error) => {
      if (error.code === "login_expired") await clear();
      throw error;
    })
    .finally(() => (refreshInProgress = null));
  return refreshInProgress;
}

export async function getToken({ interactive = false, force = false } = {}) {
  const session = await load();
  if (session && !force && session.expiresAt > Date.now()) return session.accessToken;
  if (session?.refreshToken) {
    try {
      return await refresh(session.refreshToken);
    } catch (error) {
      if (error.code !== "login_expired" || !interactive) throw error;
    }
  }
  if (!interactive) throw new KeeptuneError("login_expired");
  return login();
}

export const isConnected = async () => Boolean(await load());
export const disconnect = clear;
