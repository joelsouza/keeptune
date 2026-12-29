(() => {
  const CHECK_EVERY = 2000;
  const HIDE_AFTER = 15000; // Keep the button for a short pause.
  let ui = null;
  let song = null;
  let hidden = false; // Closed by the person on this page.
  let blocked = false; // Turned off for this site.
  let timer = 0;
  let hideTimer = 0;
  let request = 0;

  const keyOf = (s) => `${s.title}\n${s.artist}`;
  const send = async (message) => {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch {
      // The extension was updated or removed while this page was open.
      return { status: "error", code: chrome.runtime?.id ? "unknown" : "reloaded" };
    }
  };

  async function save() {
    const current = song;
    const id = ++request;
    const status = await send({ type: "status" });
    if (id !== request) return;
    if (status?.connected === false) return ui.askToConnect(() => finishSave(current, id, true));
    await finishSave(current, id, false);
  }
  async function finishSave(current, id, loggingIn) {
    ui.busy(loggingIn);
    const answer = await send({ type: "save", song: current });
    if (id === request) ui.result(answer ?? { status: "error" }, current);
  }
  async function undo(uri) {
    const current = song;
    const id = ++request;
    ui.busy(false);
    const answer = await send({ type: "undo", uri });
    if (id === request) ui.result(answer ?? { status: "error" }, current);
  }
  function close() {
    hidden = true;
    request++;
    ui.hide();
  }

  function check() {
    if (hidden || blocked) return;
    const found = keeptuneDetect();
    if (ui?.isBusy()) return; // Do not change the song under the person's click.
    if (!found) {
      if (song) ui.hide();
      song = null;
      return;
    }
    if (song && keyOf(song) === keyOf(found)) return;
    song = found;
    ui ??= keeptuneUI({ onSave: save, onUndo: undo, onClose: close });
    ui.showSong(song);
  }

  function setAudible(audible) {
    clearTimeout(hideTimer);
    if (audible) {
      if (timer) return;
      timer = setInterval(check, CHECK_EVERY);
      check();
    } else if (timer) {
      hideTimer = setTimeout(function stop() {
        if (ui?.isBusy()) return void (hideTimer = setTimeout(stop, 3000));
        clearInterval(timer);
        timer = 0;
        song = null;
        ui?.hide();
      }, HIDE_AFTER);
    }
  }

  function setBlocked(sites) {
    blocked = Boolean(sites?.includes(location.hostname));
    if (blocked) {
      request++;
      song = null;
      ui?.hide();
    } else {
      hidden = false;
      if (timer) check();
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === "audible") setAudible(message.audible);
    if (message.type === "site") sendResponse({ site: location.hostname, blocked });
  });
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.blockedSites) setBlocked(changes.blockedSites.newValue);
  });
  chrome.storage.local.get("blockedSites").then(async ({ blockedSites }) => {
    setBlocked(blockedSites);
    setAudible((await send({ type: "hello" })).audible);
  });
})();
