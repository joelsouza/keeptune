import { API_URL } from "./config.js";
import { KeeptuneError, getToken } from "./auth.js";
import { buildQueries, pickTrack } from "./match.js";

async function call(path, { method = "GET", params, interactive, retried } = {}) {
  const token = await getToken({ interactive, force: retried });
  let response;
  try {
    response = await fetch(`${API_URL}${path}?${new URLSearchParams(params)}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new KeeptuneError("offline");
  }
  if (response.status === 401 && !retried) return call(path, { method, params, interactive, retried: true });
  if (response.status === 401) throw new KeeptuneError("login_expired");
  if (response.status === 403) throw new KeeptuneError("not_allowed");
  if (response.status === 429) throw new KeeptuneError("too_many");
  if (!response.ok) throw new KeeptuneError("spotify_down");
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function findTrack(song) {
  let best = null;
  for (const q of buildQueries(song)) {
    const data = await call("/search", { params: { q, type: "track", limit: 10 }, interactive: true });
    const found = pickTrack(song, data?.tracks?.items ?? []);
    if (found && (!best || found.score > best.score)) best = found;
    if (best?.score >= 0.85) break;
  }
  return best?.track ?? null;
}

// The page can block images from other sites, so the bytes travel in the message.
async function loadArtwork(images = []) {
  const image = [...images].sort((a, b) => a.width - b.width).find((i) => i.width >= 96) ?? images[0];
  if (!image) return null;
  try {
    const response = await fetch(image.url);
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  } catch {
    return null;
  }
}

export async function saveSong(song) {
  const track = await findTrack(song);
  if (!track) return { status: "not_found" };
  const params = { uris: track.uri };
  const [already] = (await call("/me/library/contains", { params })) ?? [];
  if (!already) await call("/me/library", { method: "PUT", params });
  return {
    status: already ? "already" : "saved",
    track: {
      uri: track.uri,
      name: track.name,
      artist: track.artists.map((a) => a.name).join(", "),
      url: track.external_urls?.spotify ?? `https://open.spotify.com/track/${track.id}`,
      artwork: await loadArtwork(track.album?.images),
    },
  };
}

export const removeSong = (uri) => call("/me/library", { method: "DELETE", params: { uris: uri } });
