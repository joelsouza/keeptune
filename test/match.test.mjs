import test from "node:test";
import assert from "node:assert/strict";
import { buildQueries, cleanArtist, cleanTitle, parseSong, pickTrack } from "../src/background/match.js";

const track = (name, artist, album = "") => ({
  uri: `spotify:track:${name}`, name, artists: [].concat(artist).map((n) => ({ name: n })), album: { name: album },
});
const pick = (song, ...tracks) => pickTrack(song, tracks)?.track.name ?? null;

test("removes video noise and keeps the version", () => {
  assert.equal(cleanTitle("Coldplay - Yellow (Official Video) [4K]"), "Coldplay - Yellow");
  assert.equal(cleanTitle("Nirvana - Lithium (Live at Reading)"), "Nirvana - Lithium (Live at Reading)");
  assert.equal(cleanTitle("Artist - Song ft. Other"), "Artist - Song");
});

test("cleans channel names", () => {
  assert.equal(cleanArtist("Radiohead - Topic"), "Radiohead");
  assert.equal(cleanArtist("TaylorSwiftVEVO"), "Taylor Swift");
});

test("reads the title before the channel name", () => {
  assert.deepEqual(parseSong({ title: "Coldplay - Yellow", artist: "Some Uploader" })[0], { artist: "Coldplay", title: "Yellow" });
  assert.deepEqual(parseSong({ title: "Creep", artist: "Radiohead - Topic" })[0], { artist: "Radiohead", title: "Creep" });
});

test("queries respect the Spotify size limit", () => {
  for (const q of buildQueries({ title: `A - ${"long ".repeat(100)}`, artist: "" })) assert.ok(q.length <= 240);
});

test("finds common YouTube and radio forms", () => {
  assert.equal(pick({ title: "Queen – Bohemian Rhapsody (Official Video Remastered)", artist: "Queen Official" },
    track("Bohemian Rhapsody - Remastered 2011", "Queen")), "Bohemian Rhapsody - Remastered 2011");
  assert.equal(pick({ title: "JORGE BEN JOR - MAS QUE NADA", artist: "Rádio Exemplo" }, track("Mas, Que Nada!", "Jorge Ben Jor")), "Mas, Que Nada!");
  assert.equal(pick({ title: "Garota de Ipanema - João Gilberto", artist: "" }, track("Garota De Ipanema", "João Gilberto")), "Garota De Ipanema");
  assert.equal(pick({ title: "Queen Bohemian Rhapsody", artist: "random channel" }, track("Bohemian Rhapsody", "Queen")), "Bohemian Rhapsody");
  assert.equal(pick({ title: "A & B - Song", artist: "" }, track("Song", ["A", "B"])), "Song");
});

test("never picks the wrong artist, a cover or a karaoke version", () => {
  assert.equal(pick({ title: "Adele - Hello", artist: "" }, track("Hello", "Lionel Richie")), null);
  assert.equal(pick({ title: "Adele - Hello", artist: "" }, track("Hello (Karaoke Version)", "Adele")), null);
  assert.equal(pick({ title: "Lofi hip hop radio 24/7", artist: "Lofi Girl" }, track("Snowman", "WYS")), null);
});

test("prefers the version that is playing", () => {
  const live = track("Lithium - Live", "Nirvana", "Live at Reading");
  const studio = track("Lithium", "Nirvana", "Nevermind");
  assert.equal(pick({ title: "Nirvana - Lithium", artist: "" }, live, studio), "Lithium");
  assert.equal(pick({ title: "Nirvana - Lithium (Live at Reading)", artist: "" }, studio, live), "Lithium - Live");
});
