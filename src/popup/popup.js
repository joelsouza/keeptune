const $ = (id) => document.getElementById(id);
const t = (key) => chrome.i18n.getMessage(key);
document.documentElement.lang = chrome.i18n.getUILanguage();
for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);

let connected = false;
function draw() {
  $("hint").textContent = t(connected ? "popupConnected" : "popupStart");
  $("account").textContent = t(connected ? "disconnect" : "connect");
  $("account").classList.toggle("primary", !connected);
  $("account").hidden = false;
  $("consent").hidden = connected;
  document.querySelector("footer").hidden = !connected; // The consent text has the same link.
}

$("account").addEventListener("click", async () => {
  $("account").disabled = true;
  $("error").textContent = "";
  const answer = await chrome.runtime.sendMessage({ type: connected ? "disconnect" : "connect" });
  $("account").disabled = false;
  if (answer.status === "error") $("error").textContent = t(answer.code === "login_cancelled" ? "loginCancelled" : answer.code === "offline" ? "error_offline" : "error_spotify_down");
  else connected = answer.connected;
  draw();
});

async function drawSite() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const answer = await chrome.tabs.sendMessage(tab.id, { type: "site" }).catch(() => null);
  if (!answer?.site) return; // Browser pages have no content script.
  $("site").textContent = answer.site;
  $("site-on").checked = !answer.blocked;
  $("site-row").hidden = false;
  $("site-on").addEventListener("change", async () => {
    const { blockedSites = [] } = await chrome.storage.local.get("blockedSites");
    const others = blockedSites.filter((s) => s !== answer.site);
    await chrome.storage.local.set({ blockedSites: $("site-on").checked ? others : [...others, answer.site] });
  });
}

({ connected } = await chrome.runtime.sendMessage({ type: "status" }));
draw();
await drawSite();
