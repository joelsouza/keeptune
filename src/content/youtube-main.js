// Runs in the YouTube page, because only the page can read the player data.
// It answers with the video that is open now. It changes nothing.
document.addEventListener("keeptune:ask", () => {
  let detail = null;
  try {
    const response = document.getElementById("movie_player")?.getPlayerResponse?.();
    if (response?.videoDetails) {
      detail = JSON.stringify({
        title: response.videoDetails.title,
        artist: response.videoDetails.author,
        category: response.microformat?.playerMicroformatRenderer?.category ?? null,
      });
    }
  } catch { /* YouTube changed. The content script uses the media session. */ }
  document.dispatchEvent(new CustomEvent("keeptune:answer", { detail }));
});
