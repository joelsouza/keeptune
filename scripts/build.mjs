// Copies src to dist/chrome and dist/firefox and writes each manifest.
import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const read = async (path) => JSON.parse(await readFile(path, "utf8"));
const { version } = await read("package.json");
const ids = await read("extension-ids.json");
const release = process.argv.includes("--release");

const icons = Object.fromEntries([16, 32, 48, 128].map((s) => [s, `icons/icon-${s}.png`]));
const base = {
  manifest_version: 3,
  name: "Keeptune",
  version,
  description: "__MSG_description__",
  default_locale: "en",
  icons,
  permissions: ["identity", "storage"],
  action: { default_popup: "popup/popup.html", default_title: "Keeptune", default_icon: icons },
  content_scripts: [
    { matches: ["https://www.youtube.com/*"], js: ["content/youtube-main.js"], run_at: "document_start", world: "MAIN" },
    {
      matches: ["http://*/*", "https://*/*"],
      exclude_matches: ["https://*.spotify.com/*"],
      js: ["content/detect.js", "content/ui.js", "content/main.js"],
      run_at: "document_idle",
    },
  ],
  web_accessible_resources: [{ resources: ["content/ui.css", "pages/legal.html"], matches: ["http://*/*", "https://*/*"] }],
};
const manifests = {
  chrome: {
    ...base,
    minimum_chrome_version: "120",
    background: { service_worker: "background/main.js", type: "module" },
    // The key fixes the ID of the local copy. The store does not accept it.
    ...(release ? {} : { key: ids.chrome.manifestKey }),
  },
  firefox: {
    ...base,
    background: { scripts: ["background/main.js"], type: "module" },
    browser_specific_settings: {
      gecko: {
        id: ids.firefox.geckoId,
        strict_min_version: "142.0",
        data_collection_permissions: { required: ["websiteContent", "authenticationInfo"] },
      },
    },
  },
};

await rm("dist", { recursive: true, force: true });
for (const [name, manifest] of Object.entries(manifests)) {
  const target = `dist/${name}`;
  await mkdir(target, { recursive: true });
  await cp("src", target, { recursive: true, filter: (path) => !path.endsWith(".svg") && !path.endsWith(".DS_Store") });
  await writeFile(`${target}/manifest.json`, JSON.stringify(manifest, null, 2));
  if (release) execFileSync("zip", ["-qr", `../keeptune-${name}-${version}.zip`, "."], { cwd: target });
}
console.log(`Built Keeptune ${version} for Chrome and Firefox${release ? " (store packages in dist/)" : ""}.`);
