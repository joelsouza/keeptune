import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

let storage, calls, replies, authUrl;
const json = (body, status = 200) => new Response(body === null ? "" : JSON.stringify(body), { status });

globalThis.chrome = {
  storage: { local: {
    get: async (key) => ({ [key]: storage[key] }),
    set: async (value) => Object.assign(storage, value),
    remove: async (key) => { delete storage[key]; },
  } },
  identity: {
    getRedirectURL: (path) => `https://example.chromiumapp.org/${path}`,
    launchWebAuthFlow: async ({ url }) => {
      authUrl = new URL(url);
      return `https://example.chromiumapp.org/callback?code=abc&state=${authUrl.searchParams.get("state")}`;
    },
  },
};
globalThis.fetch = async (url, options = {}) => {
  const { pathname, searchParams } = new URL(url);
  const key = `${options.method ?? "GET"} ${pathname}`;
  calls.push({ key, params: searchParams, body: options.body });
  const reply = replies[key];
  return typeof reply === "function" ? reply(calls) : json(reply);
};

const { saveSong, removeSong } = await import("../src/background/spotify.js");
const { getToken } = await import("../src/background/auth.js");
const yellow = { id: "1", uri: "spotify:track:1", name: "Yellow", artists: [{ name: "Coldplay" }], album: { name: "Parachutes", images: [] } };
const song = { title: "Coldplay - Yellow", artist: "" };
const fresh = () => ({ accessToken: "old", refreshToken: "r1", expiresAt: Date.now() + 1e6 });

beforeEach(() => {
  storage = {}; calls = []; authUrl = null;
  replies = {
    "POST /api/token": { access_token: "new", refresh_token: "r2", expires_in: 3600 },
    "GET /v1/search": { tracks: { items: [yellow] } },
    "GET /v1/me/library/contains": [false],
    "PUT /v1/me/library": null,
    "DELETE /v1/me/library": null,
  };
});

test("first click: logs in with PKCE, then saves", async () => {
  const result = await saveSong(song);
  assert.equal(result.status, "saved");
  assert.equal(authUrl.searchParams.get("code_challenge_method"), "S256");
  assert.equal(authUrl.searchParams.get("scope"), "user-library-modify user-library-read");
  assert.ok(calls[0].body.get("code_verifier").length >= 43);
  assert.equal(calls.at(-1).key, "PUT /v1/me/library");
  assert.equal(calls.at(-1).params.get("uris"), "spotify:track:1");
});

test("does not save a song that is already there", async () => {
  storage.session = fresh();
  replies["GET /v1/me/library/contains"] = [true];
  assert.equal((await saveSong(song)).status, "already");
  assert.ok(!calls.some((c) => c.key.startsWith("PUT")));
});

test("saves nothing when there is no match", async () => {
  storage.session = fresh();
  replies["GET /v1/search"] = { tracks: { items: [{ ...yellow, artists: [{ name: "Other" }] }] } };
  assert.equal((await saveSong(song)).status, "not_found");
  assert.ok(!calls.some((c) => c.key.startsWith("PUT")));
});

test("parallel refreshes send one request and keep the new token", async () => {
  storage.session = { ...fresh(), expiresAt: 0 };
  assert.deepEqual(await Promise.all([getToken(), getToken()]), ["new", "new"]);
  assert.equal(calls.length, 1);
  assert.equal(storage.session.refreshToken, "r2");
});

test("a network failure keeps the login", async () => {
  storage.session = { ...fresh(), expiresAt: 0 };
  replies["POST /api/token"] = () => { throw new TypeError("network"); };
  await assert.rejects(getToken(), { code: "offline" });
  assert.ok(storage.session);
});

test("an expired login asks for a new one on click", async () => {
  storage.session = { ...fresh(), expiresAt: 0 };
  let n = 0;
  replies["POST /api/token"] = () => n++ === 0 ? json({ error: "invalid_grant" }, 400) : json({ access_token: "x", refresh_token: "y", expires_in: 3600 });
  assert.equal((await saveSong(song)).status, "saved");
  assert.ok(authUrl);
});

test("refreshes once on 401 and reports 403", async () => {
  storage.session = fresh();
  let n = 0;
  replies["DELETE /v1/me/library"] = () => json(null, n++ === 0 ? 401 : 200);
  await removeSong("spotify:track:1");
  replies["DELETE /v1/me/library"] = () => json(null, 403);
  await assert.rejects(removeSong("spotify:track:1"), { code: "not_allowed" });
});
