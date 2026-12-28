# Keeptune

Browser extension for Chrome and Firefox. When a song plays on YouTube or a web radio, a small button shows up. One click saves the song to Spotify Liked Songs.

## Try it

1. Run `npm run build`.
2. **Chrome:** open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select `dist/chrome`.
3. **Firefox:** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and select `dist/firefox/manifest.json`.

## How it works

- `src/content/detect.js` finds the song on the page.
- `src/content/ui.js` draws the button and the result card.
- `src/background/match.js` decides if a Spotify result is the same song. If it is not sure, it saves nothing.
- `src/background/auth.js` does the Spotify login (PKCE, no server, no secret).

## Test

- `npm test`: matching, login and API logic.
- `npm run test:e2e`: the real extension in Chromium, with fake Spotify answers. Set `CHROMIUM` to use a Chromium that is already installed.
- `npm run lint:firefox`: the Mozilla store checks.

## Release

1. Run `npm run build -- --release`. The store packages are written to `dist/`.
2. The Chrome Web Store gives the extension a new ID. Add `https://<new-id>.chromiumapp.org/callback` to the redirect URIs in the Spotify dashboard.
3. Public use needs Spotify Business access. Until then, only the owner and up to 5 users in **User Management** can save songs.

## Limits

- A radio must show the song in the browser media session or as text on the page.
- Players inside an iframe from another page are not read.
