// What the game says when it can't be shown, or not well enough to play. It is drawn with WebGL 2 and there is no
// plainer version of it to go on in, so each of these says what is wrong and what helps. The pages' own few words
// for when not even this file arrives are in demolition.html and airport.html.

const SETTINGS = "graphics acceleration in the browser's settings";

export const TROUBLE = {
  graphics: `This browser isn't giving the game 3D graphics (WebGL 2), and it can't be drawn without them. Turn on ${SETTINGS}, or use an up-to-date Chrome, Edge, Firefox or Safari.`,
  download: "Part of the game didn't download. Check the connection and try again.",
  lost: "The browser has stopped this page's 3D graphics, and the picture went with them. Load the page again to play on.",
  /** `fps`: pictures a second, at the plainest the game gets. */
  slow: (fps) => `The game gets only ${fps} pictures a second here, even at its plainest. Turning on ${SETTINGS} usually helps, and so does closing other tabs.`,
  /** Anything else: what the browser had to say about it. */
  other: (message) => `This stage couldn't start: ${String(message).replace(/\.+$/, '')}.`,
};

/** Whether this browser gives a page the graphics that all of it is drawn with. */
export function hasGraphics() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // (handed back: a page is only given so many)
    return !!gl;
  } catch {
    return false;
  }
}

/** What to say about `err`, which kept a stage from starting. */
export function causeOf(err) {
  if (!hasGraphics()) return TROUBLE.graphics;
  const message = err?.message ?? String(err);
  // (What a browser says when a file doesn't come: Chrome, Firefox, Safari; and the last is our own, models3d.js.)
  if (/fetch|network|load failed|import(ing a|ed) module|didn't arrive/i.test(message)) return TROUBLE.download;
  return TROUBLE.other(message);
}
