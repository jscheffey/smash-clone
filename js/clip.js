// KO clips: the instant replay of the match's final KO, recorded as a short video (WebM, or MP4 on
// Safari) that the results screen offers to save or share. Cosmetic and page-side only.
//
// While the replay plays, main.js calls `frame(canvas)` after each draw: the frame is copied, scaled
// down to at most CLIP.width wide, onto a small canvas with a corner tag, and that canvas is what
// MediaRecorder records (with the game's sound, when there is any). Nothing is recorded during play.

export const CLIP = {
  width: 1280, // the clip is at most this wide (px); height keeps the screen's shape
  fps: 60,
  bitrate: 5_000_000,
  minMs: 800, // a replay skipped sooner than this makes no clip
  tag: 'PLATFORM FIGHTER',
};

/** The first container the browser can record: WebM (VP9, then VP8), else MP4 (Safari). */
export function pickMime(isTypeSupported) {
  const choices = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a', 'video/mp4'];
  return choices.find((m) => isTypeSupported(m)) ?? null;
}

/** The clip's size for a `w` × `h` screen: no wider than CLIP.width, even numbers (encoders like them). */
export function clipSize(w, h) {
  const k = Math.min(1, CLIP.width / Math.max(1, w));
  const even = (v) => Math.max(2, 2 * Math.round((v * k) / 2));
  return { w: even(w), h: even(h) };
}

export class ClipRecorder {
  constructor() {
    this.mime =
      typeof MediaRecorder === 'function' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype
        ? pickMime((m) => MediaRecorder.isTypeSupported(m))
        : null;
    this.rec = null;
    this.canvas = null;
    this.chunks = [];
    this.startedAt = 0;
    this.clip = null; // the last clip: { blob, url, name } once saved
    this.pending = null; // Promise of the clip while the recorder finishes
  }

  get supported() {
    return !!this.mime;
  }

  /** Forget the last clip (a new match starts). */
  clear() {
    this.cancel();
    if (this.clip) URL.revokeObjectURL(this.clip.url);
    this.clip = null;
    this.pending = null;
  }

  /** Start recording frames copied from `source` (a canvas); `audio` is a MediaStream or null. */
  start(source, audio) {
    this.clear();
    if (!this.supported) return false;
    const { w, h } = clipSize(source.width, source.height);
    this.canvas ??= document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    const stream = this.canvas.captureStream(CLIP.fps);
    for (const track of audio?.getAudioTracks() ?? []) stream.addTrack(track);
    try {
      this.rec = new MediaRecorder(stream, { mimeType: this.mime, videoBitsPerSecond: CLIP.bitrate });
    } catch {
      this.rec = null;
      return false;
    }
    this.chunks = [];
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start(250);
    this.startedAt = performance.now();
    this.frame(source);
    return true;
  }

  get recording() {
    return this.rec?.state === 'recording';
  }

  /** Copy the screen into the clip (call after each draw while recording). */
  frame(source) {
    if (!this.recording) return;
    const c = this.canvas.getContext('2d');
    const { width: w, height: h } = this.canvas;
    c.drawImage(source, 0, 0, w, h);
    // A small corner tag, so a clip sent to a friend says what it is.
    const size = Math.round(h * 0.03);
    c.font = `900 ${size}px system-ui, sans-serif`;
    c.textAlign = 'right';
    c.textBaseline = 'bottom';
    c.lineWidth = Math.max(2, size * 0.18);
    c.strokeStyle = 'rgba(0,0,0,0.6)';
    c.fillStyle = 'rgba(255,255,255,0.85)';
    const x = w - size * 0.8;
    const y = h - size * 0.7;
    c.strokeText(CLIP.tag, x, y);
    c.fillText(CLIP.tag, x, y);
  }

  /** Stop recording. Resolves to the clip ({ blob, url, name }) or null if it was too short. */
  stop() {
    const rec = this.rec;
    if (!rec || rec.state === 'inactive') return Promise.resolve(this.clip);
    this.rec = null;
    const long = performance.now() - this.startedAt >= CLIP.minMs;
    this.pending = new Promise((resolve) => {
      rec.onstop = () => {
        this.pending = null;
        if (!long || !this.chunks.length) return resolve(null);
        const type = this.mime.split(';')[0];
        const blob = new Blob(this.chunks, { type });
        this.chunks = [];
        this.clip = { blob, url: URL.createObjectURL(blob), name: `ko-clip.${type === 'video/mp4' ? 'mp4' : 'webm'}` };
        resolve(this.clip);
      };
      rec.stop();
    });
    return this.pending;
  }

  /** Drop a recording in progress without making a clip. */
  cancel() {
    if (!this.rec) return;
    this.rec.onstop = null;
    if (this.rec.state !== 'inactive') this.rec.stop();
    this.rec = null;
    this.chunks = [];
  }

  /** Save the clip: share it where the browser can share files (phones), else download it. */
  async save(preferShare = false) {
    const clip = this.clip;
    if (!clip) return false;
    const file = typeof File === 'function' ? new File([clip.blob], clip.name, { type: clip.blob.type }) : null;
    if (preferShare && file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'KO!' });
        return true;
      } catch {
        // cancelled or refused: fall back to a download
      }
    }
    const a = document.createElement('a');
    a.href = clip.url;
    a.download = clip.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  }
}
