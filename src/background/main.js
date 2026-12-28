import { disconnect, isConnected, login } from "./auth.js";
import { removeSong, saveSong } from "./spotify.js";

const handlers = {
  hello: async (_message, sender) => ({ audible: Boolean(sender.tab?.audible) }),
  save: ({ song }) => saveSong({
    title: String(song?.title ?? "").slice(0, 300),
    artist: String(song?.artist ?? "").slice(0, 200),
  }),
  undo: async ({ uri }) => {
    await removeSong(uri);
    return { status: "removed" };
  },
  status: async () => ({ connected: await isConnected() }),
  connect: async () => {
    await login();
    return { connected: true };
  },
  disconnect: async () => {
    await disconnect();
    return { connected: false };
  },
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !Object.hasOwn(handlers, message?.type)) return false;
  handlers[message.type](message, sender).then(sendResponse, (error) => {
    if (!error.code) console.error("Keeptune: unexpected error", error);
    sendResponse({ status: "error", code: error.code ?? "unknown" });
  });
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.audible === undefined) return;
  chrome.tabs.sendMessage(tabId, { type: "audible", audible: change.audible }).catch(() => {});
});
