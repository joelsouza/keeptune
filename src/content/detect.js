// Finds the song that the page says is playing. Returns { title, artist } or null.
globalThis.keeptuneDetect = (() => {
  const host = location.hostname;
  const isYouTube = /(^|\.)youtube\.com$/.test(host);
  const isYouTubeMusic = host === "music.youtube.com";
  const SEPARATOR = /\s[-–—]\s/;
  const text = (value) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

  function mediaSession() {
    const data = navigator.mediaSession?.metadata;
    const title = text(data?.title);
    return title ? { title, artist: text(data.artist) } : null;
  }

  function askYouTube() {
    let answer = null;
    const listen = (event) => { answer = event.detail; };
    document.addEventListener("keeptune:answer", listen);
    document.dispatchEvent(new CustomEvent("keeptune:ask")); // The answer is synchronous.
    document.removeEventListener("keeptune:answer", listen);
    try {
      return typeof answer === "string" ? JSON.parse(answer) : null;
    } catch {
      return null;
    }
  }

  function youTube() {
    const session = mediaSession();
    if (isYouTubeMusic) return session;
    if (!/^\/(watch|live)/.test(location.pathname)) return null;
    const video = askYouTube();
    if (video?.category && video.category !== "Music") return null;
    const song = video?.title ? { title: text(video.title), artist: text(video.artist) } : session;
    if (!song) return null;
    // With no category, accept only what looks like a song.
    if (!video?.category && !SEPARATOR.test(song.title) && !/ - Topic$/.test(song.artist)) return null;
    return song;
  }

  // Many radios show the song only as text. These are the usual names of those elements.
  const NAMES = ["now-playing", "nowplaying", "now_playing", "current-song", "currentsong", "current_song",
    "current-track", "currenttrack", "current_track", "song-title", "songtitle", "song_title",
    "track-title", "tracktitle", "track_title", "onair", "on-air", "tocando"];
  const SELECTOR = NAMES.flatMap((n) => [`[class*="${n}" i]`, `[id*="${n}" i]`]).join(",");
  const LABEL = /^(now playing|on air|tocando( agora)?|no ar|você está ouvindo|current (song|track))\s*:?\s*/i;

  function pageText() {
    for (const element of [...document.querySelectorAll(SELECTOR)].slice(0, 40)) {
      if (!element.checkVisibility?.()) continue;
      const value = text(element.innerText).replace(LABEL, "");
      if (value.length >= 5 && value.length <= 120 && SEPARATOR.test(value)) return { title: value, artist: "" };
    }
    return null;
  }

  function radio() {
    const session = mediaSession();
    // A title alone can be a film, a call or a news video.
    if (session && (session.artist || SEPARATOR.test(session.title))) return session;
    return pageText();
  }

  return () => (isYouTube ? youTube() : radio());
})();
