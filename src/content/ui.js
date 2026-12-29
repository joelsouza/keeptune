// Draws the button and the result card in a closed shadow root.
// Nodes are built with the DOM API, so page text can never become HTML.
globalThis.keeptuneUI = ({ onSave, onUndo, onClose }) => {
  const t = (key, value) => chrome.i18n.getMessage(key, value);
  const SVG = "http://www.w3.org/2000/svg";
  const ICONS = {
    plus: "M12 5v14M5 12h14",
    check: "M5 12.5l4.5 4.5L19 7.5",
    spin: "M12 3a9 9 0 1 0 9 9",
    cross: "M6 6l12 12M18 6L6 18",
    spotify: "M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z",
  };

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value);
    }
    node.append(...children.filter((c) => c !== null && c !== undefined));
    return node;
  }
  function icon(name) {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", name);
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", ICONS[name]);
    svg.append(path);
    return svg;
  }

  const host = document.createElement("keeptune-button");
  host.style.display = "none"; // Until the stylesheet is ready.
  const shadow = host.attachShadow({ mode: "closed" });
  const css = el("link", { rel: "stylesheet", href: chrome.runtime.getURL("content/ui.css") });
  css.addEventListener("load", () => { host.style.display = ""; });

  const title = el("b");
  const subtitle = el("small");
  const save = el("button", { type: "button", class: "save", onclick: () => pill.dataset.state === "idle" && onSave() },
    el("span", { class: "icon" }, icon("plus"), icon("spin"), icon("check")),
    el("span", { class: "label" }, el("span", {}, title, subtitle)));
  const close = el("button", { type: "button", class: "close", "aria-label": t("hide"), title: t("hide"), onclick: () => onClose() }, icon("cross"));
  const pill = el("div", { class: "pill", "data-state": "idle" }, save, close);
  const live = el("div", { class: "sr", role: "status" });
  const root = el("div", { class: "root", role: "region", "aria-label": "Keeptune", lang: chrome.i18n.getUILanguage() }, pill, live);
  shadow.append(css, root);

  let card = null;
  let cardTimer = 0;
  let labelTimer = 0;

  async function fadeOut(node) {
    node.classList.add("closing");
    await Promise.race([
      Promise.allSettled(node.getAnimations().map((a) => a.finished)),
      new Promise((done) => setTimeout(done, 500)),
    ]);
    node.remove();
  }
  function hideCard() {
    clearTimeout(cardTimer);
    if (!card) return;
    if (card.contains(shadow.activeElement)) save.focus();
    fadeOut(card);
    card = null;
  }
  function scheduleHide(delay) {
    clearTimeout(cardTimer);
    cardTimer = setTimeout(() => {
      // Never remove a card that the person is using.
      if (card?.matches(":hover, :focus-within")) scheduleHide(2000);
      else hideCard();
    }, delay);
  }
  function showCard({ heading, text, track, actions = [], delay }) {
    hideCard();
    const textNode = Array.isArray(text) ? el("p", { class: "text" }, ...text) : text ? el("p", { class: "text" }, text) : null;
    card = el("div", { class: "card" },
      el("p", { class: "heading" }, heading), textNode,
      track ? el("div", { class: "track" }, cover(track.artwork),
        el("div", { class: "names" }, el("b", {}, track.name), el("span", {}, track.artist))) : null,
      actions.length ? el("div", { class: "actions" }, ...actions) : null,
      el("button", { type: "button", class: "card-close", "aria-label": t("close"), onclick: hideCard }, icon("cross")));
    pill.before(card);
    live.textContent = [heading, track && `${track.name}, ${track.artist}`, typeof text === "string" ? text : ""].filter(Boolean).join(". ");
    if (delay) scheduleHide(delay);
  }

  // A canvas works on pages that block images from other sites.
  function cover(base64) {
    if (!base64) return null;
    const canvas = el("canvas", { class: "cover", width: 1, height: 1, "aria-hidden": "true" });
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    createImageBitmap(new Blob([bytes])).then((bitmap) => {
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
    }, () => canvas.remove());
    return canvas;
  }
  const action = (label, onclick) => el("button", { type: "button", class: "action", onclick }, label);
  const spotifyLink = (label, href) =>
    el("a", { class: "action", href, target: "_blank", rel: "noopener noreferrer" }, icon("spotify"), label);
  const searchLink = (song) => spotifyLink(t("searchSpotify"),
    `https://open.spotify.com/search/${encodeURIComponent(`${song.title}`)}`);
  const openLabel = (duration) => {
    pill.classList.add("open");
    clearTimeout(labelTimer);
    labelTimer = setTimeout(() => pill.classList.remove("open"), duration);
  };
  function setState(state) {
    pill.dataset.state = state;
    save.setAttribute("aria-disabled", String(state !== "idle"));
  }
  function setLabel(first, second) {
    title.textContent = first;
    subtitle.textContent = second;
    save.setAttribute("aria-label", `${first}: ${second}`);
  }

  return {
    showSong(song) {
      hideCard();
      setState("idle");
      setLabel(t("save"), song.artist && !song.title.includes(song.artist) ? `${song.title} · ${song.artist}` : song.title);
      root.style.setProperty("--bottom", /(^|\.)youtube\.com$/.test(location.hostname) ? "24px" : "96px");
      if (!host.isConnected) document.documentElement.append(host);
      openLabel(4000);
    },
    hide() {
      hideCard();
      host.remove();
    },
    isBusy: () => pill.dataset.state === "busy" || Boolean(card),
    // Nothing goes to Spotify before the person reads this and clicks "Connect".
    askToConnect(onConnect) {
      showCard({
        heading: t("connecting"),
        text: [t("consent"), " ", el("a", { href: chrome.runtime.getURL("pages/legal.html"), target: "_blank", rel: "noopener" }, t("terms")), "."],
        actions: [action(t("connect"), onConnect)],
      });
      card.querySelector(".action").focus();
    },
    busy(loggingIn) {
      hideCard();
      setState("busy");
      if (loggingIn) showCard({ heading: t("connecting"), text: t("waiting") });
    },
    result(answer, song) {
      const { status, track, code } = answer;
      if (status === "saved" || status === "already") {
        setState("done");
        setLabel(t("inLiked"), track.name);
        showCard({
          heading: t(status === "saved" ? "saved" : "already"),
          track,
          delay: 7000,
          actions: [
            spotifyLink(t("openSpotify"), track.url),
            status === "saved" ? action(t("undo"), () => onUndo(track.uri)) : null,
          ].filter(Boolean),
        });
        return;
      }
      setState("idle");
      if (status === "removed") showCard({ heading: t("removed"), delay: 4000 });
      else if (status === "not_found") showCard({ heading: t("notFound"), text: t("notFoundText"), actions: [searchLink(song)], delay: 10000 });
      else if (code === "login_cancelled") showCard({ heading: t("loginCancelled"), text: t("loginCancelledText"), delay: 6000 });
      else {
        const known = ["offline", "not_allowed", "too_many", "login_expired", "reloaded"];
        const name = known.includes(code) ? code : "spotify_down";
        showCard({ heading: t(`error_${name}`), text: t(`error_${name}_text`), delay: 10000 });
      }
    },
  };
};
