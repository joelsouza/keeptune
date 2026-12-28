// Turns the text a page shows for a song into Spotify searches,
// and decides if a search result is really that song.
// It is better to save nothing than to save the wrong song.

const NOISE =
  /\b(official|oficial|video ?clipe?|videoclip|music video|video|audio|áudio|lyrics?|letra|legendado|tradução|visuali[sz]er|hd|hq|4k|8k|uhd|m\/?v|remaster(ed|izado)?|explicit|clean version|full song|clipe|premiere|color coded)\b/i;
const VERSION_WORDS = {
  live: /\b(live|ao vivo|en vivo)\b/i,
  acoustic: /\b(acoustic|ac[uú]stic[oa])\b/i,
  remix: /\b(remix|rmx|mashup|bootleg)\b/i,
};
const IMITATION_WORDS = {
  karaoke: /\b(karaoke|karaok[eê]|playback)\b/i,
  instrumental: /\binstrumental\b/i,
  cover: /\b(cover|tribute|in the style of|made famous)\b/i,
  altered: /\b(sped up|slowed|nightcore|8d|8-bit)\b/i,
};

export function normalize(text) {
  return (text ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const words = (text) => normalize(text).split(" ").filter(Boolean);

export function cleanTitle(title) {
  return (title ?? "")
    .replace(/[([{【]([^)\]}】]*)[)\]}】]/g, (whole, inner) =>
      NOISE.test(inner) || /^(feat|ft|with|prod)\b/i.test(inner) ? " " : whole)
    .replace(/\s+(feat\.?|ft\.?|featuring)\s+.*$/i, "")
    .replace(/\s*[|｜].*$/, "")
    .replace(/\s+(official\s+)?(music\s+|lyrics?\s+)?(video|audio)\s*(hd|hq|4k)?\s*$/i, "")
    .replace(/#\S+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—]+|[\s\-–—]+$/g, "")
    .trim();
}

export function cleanArtist(artist) {
  return (artist ?? "")
    .replace(/\s+-\s+Topic$/i, "")
    .replace(/VEVO$/i, "")
    .replace(/\s*\bofficial\b.*$/i, "")
    .replace(/\s+(feat\.?|ft\.?|featuring)\s+.*$/i, "")
    .replace(/([a-z])([A-Z])/g, (whole, a, b) => (/VEVO$/i.test(artist) ? `${a} ${b}` : whole))
    .trim();
}

// Returns the possible { artist, title } readings, the most likely first.
export function parseSong({ title, artist }) {
  const t = cleanTitle(title);
  const a = cleanArtist(artist);
  const found = [];
  const add = (artistPart, titlePart) => {
    const item = { artist: cleanArtist(artistPart), title: cleanTitle(titlePart) };
    if (item.artist && item.title &&
        !found.some((f) => f.artist === item.artist && f.title === item.title)) found.push(item);
  };

  const parts = t.split(/\s+[-–—~]\s+/);
  if (parts.length >= 2) {
    const [first, ...rest] = parts;
    add(first, rest.join(" - "));
    if (parts.length > 2) add(first, parts[1]);
    add(rest.join(" - "), first); // Some radios send "Title - Artist".
  }
  const quoted = t.match(/^(.+?)\s+["“‘「'](.+?)["”’」'](?=\s|$)/);
  if (quoted) add(quoted[1], quoted[2]);
  // With no separator, the artist field is the best source.
  if (a) (parts.length >= 2 || quoted ? add(a, t) : found.unshift({ artist: a, title: t }));
  return found;
}

export function buildQueries(song) {
  const readings = parseSong(song);
  const queries = readings.slice(0, 2).map((r) =>
    `track:${r.title.replace(/[":]/g, " ")} artist:${r.artist.replace(/[":]/g, " ")}`);
  if (readings[0]) queries.push(`${readings[0].artist} ${readings[0].title}`);
  queries.push(cleanTitle(song.title));
  return [...new Set(queries.map((q) => q.replace(/\s+/g, " ").trim().slice(0, 240)))].filter(Boolean);
}

function similarity(a, b) {
  const x = new Set(words(a));
  const y = new Set(words(b));
  if (!x.size || !y.size) return 0;
  let same = 0;
  for (const w of x) if (y.has(w)) same++;
  return (2 * same) / (x.size + y.size);
}

const baseName = (name) => name.replace(/\s+-\s+.*$/, "").replace(/\s*[([].*?[)\]]/g, "").trim() || name;

function artistSimilarity(wanted, artists) {
  const all = artists.map((a) => a.name);
  const wantedText = ` ${normalize(wanted)} `;
  const best = Math.max(0, ...all.map((n) => similarity(wanted, n)), similarity(wanted, all.join(" ")));
  // "Artist A & Artist B" must match a track by "Artist A".
  const inside = all.some((n) => normalize(n) && wantedText.includes(` ${normalize(n)} `));
  return inside ? Math.max(best, 0.9) : best;
}

function versionPenalty(song, track) {
  const source = `${song.title} ${song.artist ?? ""}`;
  const result = `${track.name} ${track.artists.map((a) => a.name).join(" ")} ${track.album?.name ?? ""}`;
  let penalty = 0;
  for (const re of Object.values(VERSION_WORDS)) if (re.test(source) !== re.test(result)) penalty += 0.15;
  for (const re of Object.values(IMITATION_WORDS)) if (re.test(source) !== re.test(result)) penalty += 0.5;
  return penalty;
}

export function scoreTrack(song, track) {
  const scores = parseSong(song).map((r) => {
    const t = Math.max(similarity(r.title, track.name), similarity(baseName(r.title), baseName(track.name)));
    const a = artistSimilarity(r.artist, track.artists);
    return t >= 0.6 && a >= 0.5 ? 0.6 * t + 0.4 * a : 0;
  });
  // "Queen Bohemian Rhapsody": no separator, but both names are there.
  const text = ` ${normalize(cleanTitle(song.title))} `;
  const name = normalize(baseName(track.name));
  const artist = track.artists.map((a) => normalize(a.name)).find((n) => n && text.includes(` ${n} `));
  if (name && artist && artist !== name && text.includes(` ${name} `)) {
    const covered = (words(name).length + words(artist).length) / words(text).length;
    if (covered >= 0.7) scores.push(Math.min(1, covered));
  }
  return Math.max(0, ...scores) - versionPenalty(song, track);
}

export function pickTrack(song, tracks, minimum = 0.65) {
  let best = null;
  tracks.forEach((track, index) => {
    if (!track?.uri) return;
    const score = scoreTrack(song, track) - index * 0.004; // Keep Spotify's order on a tie.
    if (score >= minimum && (!best || score > best.score)) best = { track, score };
  });
  return best;
}
