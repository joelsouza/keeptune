// Writes the 1280x800 store screenshots to store/. The interface is the real one.
// The song, the artist, the cover and the radio are made up.
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = pathToFileURL(`${root}src/`).href;
const COPY = {
  en: { lang: "en", radio: "Morning Radio", live: "Live", captions: ["A song plays. The button shows up.", "One click saves it to your Liked Songs.", "Nothing goes to Spotify before you connect."] },
  pt_BR: { lang: "pt-BR", radio: "Rádio da Manhã", live: "Ao vivo", captions: ["A música toca. O botão aparece.", "Um clique salva nas suas Músicas Curtidas.", "Nada vai para o Spotify antes de você conectar."] },
};
const song = { title: "Paper Boats", artist: "The Harbor Lights" };
const html = `<!doctype html><meta charset="utf-8"><base href="${src}"><style>
body{margin:0;height:100vh;background:#f2f2f4;color:#1d1d1f;font:14px/1.4 system-ui,"Helvetica Neue",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}
main{position:absolute;inset:40px auto auto 40px;width:226px}
h1{margin:0 0 36px;font-size:24px;line-height:1.2;font-weight:600;text-wrap:balance}
canvas{display:block;width:112px;height:112px;border-radius:8px;margin-bottom:14px}
b,small{display:block}small{color:#5c5c61}</style>
<main><h1></h1><canvas width="224" height="224"></canvas><b></b><small></small><small id="radio"></small></main>`;

await mkdir(`${root}store`, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chromium" });
try {
  for (const [locale, copy] of Object.entries(COPY)) {
    const messages = JSON.parse(await readFile(`${root}src/_locales/${locale}/messages.json`, "utf8"));
    for (const [index, caption] of copy.captions.entries()) {
      const page = await browser.newPage({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 2, colorScheme: "light" });
      await page.goto(`${src}pages/legal.html`); // A file page, so it can load the extension files.
      await page.setContent(html);
      await page.evaluate(({ messages, src, lang }) => {
        globalThis.chrome = {
          i18n: { getMessage: (key) => messages[key].message, getUILanguage: () => lang },
          runtime: { getURL: (path) => src + path },
        };
      }, { messages, src, lang: copy.lang });
      await page.addScriptTag({ path: `${root}src/content/ui.js` });
      await page.evaluate(({ index, caption, copy, song }) => {
        document.querySelector("h1").textContent = caption;
        document.querySelector("b").textContent = song.title;
        document.querySelector("small").textContent = song.artist;
        document.querySelector("#radio").textContent = `${copy.radio} · ${copy.live}`;
        const canvas = document.querySelector("canvas");
        const draw = canvas.getContext("2d");
        draw.fillStyle = "#27566b"; draw.fillRect(0, 0, 224, 224);
        draw.fillStyle = "#f3c46b"; draw.beginPath(); draw.arc(150, 84, 34, 0, 7); draw.fill();
        draw.fillStyle = "#173946"; draw.fillRect(0, 150, 224, 74);
        draw.fillStyle = "#fff"; draw.beginPath(); draw.moveTo(52, 142); draw.lineTo(150, 142); draw.lineTo(130, 172); draw.lineTo(72, 172); draw.fill();
        draw.beginPath(); draw.moveTo(100, 76); draw.lineTo(100, 134); draw.lineTo(62, 134); draw.fill();
        const ui = keeptuneUI({ onSave() {}, onUndo() {}, onClose() {} });
        ui.showSong(song);
        if (index === 1) ui.result({ status: "saved", track: { name: song.title, artist: song.artist, url: "https://open.spotify.com/", artwork: canvas.toDataURL().split(",")[1] } }, song);
        if (index === 2) ui.askToConnect(() => {});
      }, { index, caption, copy, song });
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${root}store/${locale}-${index + 1}.png` });
      await page.close();
    }
  }
} finally {
  await browser.close();
}
