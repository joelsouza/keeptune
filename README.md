# Keeptune

Saves the song playing on YouTube or web radio to your Spotify Liked Songs.

![A song plays on a web radio. One click on the button saves it to Spotify Liked Songs.](docs/demo.gif)

## Build

Needs Node.js 20 or later. There is nothing to install first.

```sh
git clone https://github.com/joelsouza/keeptune.git
cd keeptune
npm run build
```

## Install

**Chrome:** open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select `dist/chrome`.

**Firefox:** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and select `dist/firefox/manifest.json`. Firefox removes it when it closes.

Spotify limits new apps to a few approved accounts. To use your own, create an app in the [Spotify dashboard](https://developer.spotify.com/dashboard), add the two `redirectUri` values from `extension-ids.json`, and put your client ID in `src/background/config.js`.

## Limits

- The radio must show the song name on the page or in the browser media controls.
- Players inside an iframe are not read.
- If no Spotify result is a clear match, nothing is saved.

## Test

```sh
npm test
npm install && npm run test:e2e
```

The second line runs the extension in Chromium with fake Spotify answers. Set `CHROMIUM` to the path of your Chromium.
