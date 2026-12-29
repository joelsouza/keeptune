// Loads the real extension in Chromium. Only the Spotify answers are fake.
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const shots = process.env.SHOTS;
const work = await mkdtemp(join(tmpdir(), "keeptune-"));
const extension = join(work, "extension");
await cp("dist/chrome", extension, { recursive: true });
// The test must see inside the shadow root.
const uiFile = join(extension, "content/ui.js");
await writeFile(uiFile, (await readFile(uiFile, "utf8")).replace('mode: "closed"', 'mode: "open"'));

function tone(seconds = 60, rate = 8000) {
  const data = Buffer.alloc(44 + seconds * rate, 128);
  data.write("RIFF", 0); data.writeUInt32LE(36 + seconds * rate, 4); data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate, 28); data.writeUInt16LE(1, 32); data.writeUInt16LE(8, 34); data.write("data", 36);
  data.writeUInt32LE(seconds * rate, 40);
  for (let i = 0; i < seconds * rate; i++) data[44 + i] = 128 + 4 * Math.sin((i / rate) * 440 * 2 * Math.PI);
  return data;
}
const wav = tone();
const page = (body, script) => `<!doctype html><title>Radio</title><body style="font-family:sans-serif;margin:40px;background:Canvas;color-scheme:light dark"><h1>Rádio Teste</h1>${body}<button id=play>Play</button><audio id=a src=/tone.wav loop></audio><script nonce=x>${script}document.getElementById('play').onclick=()=>a.play()</script>`;
const pages = {
  "/session": page("", "navigator.mediaSession.metadata=new MediaMetadata({title:'Yellow',artist:'Coldplay'});window.next=(title,artist)=>navigator.mediaSession.metadata=new MediaMetadata({title,artist});"),
  "/text": page("<div class='player-now-playing'>Tocando agora: Coldplay - Yellow</div>", ""),
  "/film": page("", "navigator.mediaSession.metadata=new MediaMetadata({title:'Some film'});"),
};
const server = createServer((request, response) => {
  if (request.url === "/tone.wav") return response.writeHead(200, { "Content-Type": "audio/wav" }).end(wav);
  response.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; media-src 'self'; script-src 'nonce-x'; style-src 'unsafe-inline'; require-trusted-types-for 'script'",
  }).end(pages[request.url] ?? "");
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const origin = `http://127.0.0.1:${server.address().port}`;

const context = await chromium.launchPersistentContext(join(work, "profile"), {
  ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chromium" }), headless: true, viewport: { width: 900, height: 600 }, ignoreDefaultArgs: ["--mute-audio"], colorScheme: process.env.SCHEME ?? "light",
  args: [...(process.env.CHROMIUM ? ["--headless=new"] : []), `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
const step = (text) => console.log(`ok - ${text}`);
try {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const { chrome: ids } = JSON.parse(await readFile("extension-ids.json", "utf8"));
  assert.equal(await worker.evaluate(() => chrome.identity.getRedirectURL("callback")), ids.redirectUri);
  step("the login address is the one registered at Spotify");

  const png = (await readFile("src/icons/icon-128.png")).toString("base64");
  await worker.evaluate((image) => {
    globalThis.calls = [];
    globalThis.saved = false;
    globalThis.logins = 0;
    chrome.identity.launchWebAuthFlow = async ({ url }) => {
      logins++;
      await new Promise((done) => setTimeout(done, 1200));
      return `https://x/callback?code=1&state=${new URL(url).searchParams.get("state")}`;
    };
    const track = { id: "1", uri: "spotify:track:1", name: "Yellow", artists: [{ name: "Coldplay" }],
      external_urls: { spotify: "https://open.spotify.com/track/1" }, album: { name: "Parachutes", images: [{ url: "https://i.scdn.co/image/x", width: 128 }] } };
    globalThis.fetch = async (url, { method = "GET" } = {}) => {
      const { pathname } = new URL(url);
      calls.push(`${method} ${pathname}`);
      const json = (body) => new Response(JSON.stringify(body));
      if (pathname === "/api/token") return json({ access_token: "t", refresh_token: "r", expires_in: 3600 });
      if (pathname === "/v1/search") return json({ tracks: { items: [track] } });
      if (pathname.endsWith("contains")) return json([saved]);
      if (pathname.startsWith("/image")) return new Response(Uint8Array.from(atob(image), (c) => c.charCodeAt(0)));
      if (method === "PUT") saved = true;
      if (method === "DELETE") saved = false;
      return new Response("");
    };
  }, png);

  const tab = await context.newPage();
  const shot = async (name) => { if (shots) { await tab.waitForTimeout(500); await tab.screenshot({ path: join(shots, `${name}.png`) }); } };
  const save = tab.locator("keeptune-button .save");
  const heading = tab.locator("keeptune-button .card:not(.closing) .heading");

  await tab.goto(`${origin}/session`);
  await tab.waitForTimeout(1500);
  assert.equal(await save.count(), 0);
  step("no button before the music starts");
  await tab.click("#play");
  await save.waitFor({ timeout: 8000 });
  await shot("1-button");
  step("the button shows up when the music starts, on a page with a strict security policy");

  // A person points at the "+" of the closed button, waits for it to open, and clicks.
  await tab.waitForFunction(() => !document.querySelector("keeptune-button").shadowRoot.querySelector(".pill.open"));
  await tab.waitForTimeout(400);
  const plus = await tab.locator("keeptune-button .icon").boundingBox();
  const point = [plus.x + plus.width / 2, plus.y + plus.height / 2];
  await tab.mouse.move(...point);
  await tab.waitForTimeout(400);
  await shot("1b-hover");
  assert.ok(await tab.evaluate(([x, y]) => Boolean(document.querySelector("keeptune-button").shadowRoot.elementFromPoint(x, y)?.closest(".icon")), point));
  step("the + stays under the pointer when the button opens");

  await tab.mouse.click(...point);
  await heading.filter({ hasText: "Log in to Spotify" }).waitFor();
  await shot("2-consent");
  await tab.waitForTimeout(500);
  assert.deepEqual(await worker.evaluate(() => [logins, calls]), [0, []]);
  assert.match(await tab.locator("keeptune-button .card .text a").getAttribute("href"), /pages\/legal\.html$/);
  step("nothing goes to Spotify before the person accepts the terms");
  await tab.locator("keeptune-button .card:not(.closing) .action", { hasText: "Connect Spotify" }).click();
  await tab.locator("keeptune-button .card:not(.closing) .text", { hasText: "Finish the login" }).waitFor();
  await shot("2b-login");
  await heading.filter({ hasText: "Added to Liked Songs" }).waitFor();
  await shot("3-saved");
  assert.equal(await tab.locator("keeptune-button .cover").evaluate((c) => c.width), 128);
  assert.ok(await worker.evaluate(() => saved));
  step("connect logs in and saves, with the cover");

  const visibleIcon = (svg) => { const { opacity, width } = getComputedStyle(svg); return { opacity, width }; };
  assert.deepEqual(await tab.locator("keeptune-button .card:not(.closing) .card-close svg").evaluate(visibleIcon), { opacity: "1", width: "14px" });
  await save.hover();
  await tab.waitForTimeout(400);
  assert.deepEqual(await tab.locator("keeptune-button .pill .close svg").evaluate(visibleIcon), { opacity: "1", width: "14px" });
  step("both close buttons show their icon");

  await tab.locator("keeptune-button .action", { hasText: "Undo" }).click();
  await heading.filter({ hasText: "Removed" }).waitFor();
  assert.equal(await worker.evaluate(() => saved), false);
  step("undo removes the song");

  await tab.mouse.move(10, 10);
  await tab.evaluate(() => { document.activeElement?.blur(); next("Hello", "Adele"); });
  await tab.locator("keeptune-button small", { hasText: "Hello" }).waitFor({ timeout: 12000, state: "attached" });
  await save.click();
  await heading.filter({ hasText: "Song not found" }).waitFor();
  await shot("4-not-found");
  assert.equal(await worker.evaluate(() => saved), false);
  step("a new song updates the button, and a wrong match saves nothing");

  await tab.goto(`${origin}/text`);
  await tab.click("#play");
  await tab.locator("keeptune-button small", { hasText: "Coldplay - Yellow" }).waitFor({ timeout: 8000, state: "attached" });
  step("reads radios that show the song only as text");

  const popup = await context.newPage();
  await popup.setViewportSize({ width: 300, height: 300 });
  await popup.goto(`chrome-extension://${ids.devExtensionId}/popup/popup.html`);
  await popup.locator("#account", { hasText: "Disconnect" }).waitFor();
  if (shots) await popup.screenshot({ path: join(shots, "5-popup.png") });
  await popup.click("#account");
  await popup.locator("#account", { hasText: /^Connect/ }).waitFor();
  assert.deepEqual(await worker.evaluate(() => chrome.storage.local.get("session")), {});
  await popup.locator("#consent", { hasText: "Terms and privacy" }).waitFor();
  if (shots) { await popup.mouse.move(1, 299); await popup.waitForTimeout(400); await popup.screenshot({ path: join(shots, "6-popup-consent.png") }); }
  step("disconnect deletes the login");
  await popup.evaluate(() => chrome.storage.local.set({ blockedSites: ["127.0.0.1"] }));
  await save.waitFor({ state: "detached" });
  step("a site can be turned off");
  await popup.evaluate(() => chrome.storage.local.remove("blockedSites"));

  await tab.goto(`${origin}/film`);
  await tab.click("#play");
  await tab.waitForTimeout(3500);
  assert.equal(await save.count(), 0);
  step("no button for a film");
} finally {
  await context.close();
  server.close();
  await rm(work, { recursive: true, force: true });
}
