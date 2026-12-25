/** The camera in the page. It takes pictures of 1600 by 1200, so there is nothing to make smaller, and hands each one over at
 *  once, one at a time. The browser stays in front, so a phone short of memory has no reason to close it. A video leaves the
 *  page every second. The camera is closed when the point is done. */
import { button, h, icon, note, working } from './ui.js';

const PHOTO = { width: { ideal: 1600 }, height: { ideal: 1200 } }, VIDEO = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } };
/** iPhones and Android phones both play an MP4 with these; anything else only if the phone has no better. */
const videoType = () => ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find((type) => globalThis.MediaRecorder?.isTypeSupported?.(type));
const LONGEST = 300;
const bytesOf = (canvas, quality) => new Promise((done, fail) => canvas.toBlob((blob) => (blob ? blob.arrayBuffer().then(done, fail) : fail(new Error('no picture'))), 'image/jpeg', quality));

/** `keep` puts one piece into the phone's storage: `photo(bytes, still)`, and for a video `begin(still)`, `piece(id, n, bytes)`
 *  and `end(id, count, seconds)`. `choose` opens the phone's own pictures. `video`: whether it films too. */
export const openCamera = ({ say, title, keep, choose, count, video = true }) => {
  const view = h('video', { autoplay: true, playsinline: true, muted: true }), canvas = document.createElement('canvas'), little = document.createElement('canvas');
  view.muted = true;
  let stream = null, mode = 'photo', recorder = null, closed = false, lit = false, turn = 0;
  const kept = h('p', { class: 'camera-count', 'aria-live': 'polite' }), clock = h('p', { class: 'camera-clock' });
  const shutter = h('button', { type: 'button', class: 'shutter', 'aria-label': say('take') });
  const modes = (video ? ['photo', 'video'] : []).map((name) => h('button', { type: 'button', class: 'camera-mode', onclick: () => void open(name), data: { mode: name } }, say(name)));
  const lamp = h('button', { type: 'button', class: 'button icon-only', 'aria-label': say('light'), hidden: true, onclick: async () => { lit = !lit; await stream?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: lit }] }).catch(() => undefined); } }, icon('light'));
  const message = h('div', { class: 'camera-message', hidden: true });
  const el = h('dialog', { class: 'camera', 'aria-label': title },
    h('header', {}, h('h2', {}, title), lamp, button(say('done'), () => leave(), { kind: 'light' })), view, message, clock,
    h('footer', {}, kept, h('div', { class: 'camera-modes' }, modes), h('div', { class: 'camera-buttons' }, h('button', { type: 'button', class: 'button icon-only', 'aria-label': say('picture_choose'), onclick: () => choose() }, icon('picture')), shutter, h('span', {}))));

  const stop = () => { for (const track of stream?.getTracks() ?? []) track.stop(); stream = null; view.srcObject = null; };
  const tell = async () => { kept.textContent = say('kept_here', { count: await count() }); };
  const refuse = (word) => { message.hidden = false; message.replaceChildren(h('p', {}, say(word)), button(say('picture_choose'), () => choose(), { kind: 'main', icon: 'picture' })); shutter.disabled = true; };
  const open = async (next) => {
    if (recorder) return;
    if (next === 'video' && videoType() === undefined) { note(say('video_not_here')); return; }
    const mine = turn += 1;
    stop(); mode = next; el.dataset.mode = next; shutter.setAttribute('aria-label', say(next === 'photo' ? 'take' : 'record'));
    for (const one of modes) one.setAttribute('aria-pressed', String(one.dataset.mode === next));
    if (!navigator.mediaDevices?.getUserMedia) { refuse('camera_none'); return; }
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: next === 'video', video: { facingMode: { ideal: 'environment' }, ...(next === 'photo' ? PHOTO : VIDEO) } });
      if (closed || mine !== turn) { for (const track of got.getTracks()) track.stop(); return; }
      stream = got; view.srcObject = got; await view.play().catch(() => undefined);
      message.hidden = true; shutter.disabled = false; lit = false;
      lamp.hidden = got.getVideoTracks()[0]?.getCapabilities?.().torch !== true;
    } catch (error) { if (mine === turn) refuse(error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError' ? 'camera_none' : 'camera_off'); }
  };
  /** What the camera sees now, small: the picture people see while the real one waits. */
  const still = async () => { const share = 240 / Math.max(view.videoWidth, view.videoHeight, 1); little.width = Math.round(view.videoWidth * share); little.height = Math.round(view.videoHeight * share); little.getContext('2d').drawImage(view, 0, 0, little.width, little.height); return bytesOf(little, 0.7); };

  const photo = () => working(shutter, async () => {
    if (!view.videoWidth) return;
    // Never larger than 1600 by 1200, however large a picture this camera gives.
    const share = Math.min(1, 1600 / Math.max(view.videoWidth, view.videoHeight));
    canvas.width = Math.round(view.videoWidth * share); canvas.height = Math.round(view.videoHeight * share);
    canvas.getContext('2d').drawImage(view, 0, 0, canvas.width, canvas.height);
    el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 160);
    await keep.photo(await bytesOf(canvas, 0.84), await still()); await tell();
  });
  const record = async () => {
    const type = videoType(), id = await keep.begin(await still());
    let next = 0, writing = Promise.resolve();
    const from = performance.now(), seconds = () => Math.round((performance.now() - from) / 1000);
    // Chrome writes an MP4 from one whole picture to the next. Without one every second, all of it stays in the page until the end.
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 96_000, videoKeyFrameIntervalDuration: 1000 });
    recorder.ondataavailable = ({ data }) => { if (data.size === 0) return; const n = next; next += 1; writing = writing.then(async () => keep.piece(id, n, await data.arrayBuffer())); writing.catch(() => { if (recorder?.state === 'recording') recorder.stop(); }); };
    const beat = setInterval(() => { clock.textContent = `${Math.floor(seconds() / 60)}:${String(seconds() % 60).padStart(2, '0')}`; if (seconds() >= LONGEST) recorder?.stop(); }, 250);
    const ended = new Promise((done) => { recorder.onstop = done; recorder.onerror = done; });
    el.dataset.recording = ''; shutter.setAttribute('aria-label', say('stop'));
    recorder.start(1000);
    await ended; clearInterval(beat); clock.textContent = ''; delete el.dataset.recording; recorder = null; shutter.setAttribute('aria-label', say('record'));
    await writing.catch(() => undefined);
    await keep.end(id, next, seconds()); await tell();
  };
  shutter.addEventListener('click', () => { if (mode === 'photo') void photo().catch(() => note(say('picture_failed'), 'danger')); else if (recorder) recorder.stop(); else void record().catch(() => note(say('picture_failed'), 'danger')); });

  // Another app in front: the phone takes the camera away, so a recording ends here and what was filmed is kept.
  const hidden = () => { if (document.hidden) { if (recorder?.state === 'recording') recorder.stop(); stop(); } else if (!closed) void open(mode); };
  let finished; const over = new Promise((done) => { finished = done; });
  const leave = async () => { if (closed) return; if (recorder?.state === 'recording') { recorder.stop(); while (recorder) await new Promise((done) => { setTimeout(done, 50); }); } el.close(); };
  el.addEventListener('cancel', (event) => { event.preventDefault(); void leave(); });
  el.addEventListener('close', () => {
    closed = true; stop(); document.removeEventListener('visibilitychange', hidden);
    // A canvas keeps its memory until it is made empty.
    for (const one of [canvas, little]) { one.width = 0; one.height = 0; }
    el.remove(); finished();
  });
  document.addEventListener('visibilitychange', hidden);
  document.body.append(el); el.showModal(); void tell(); void open('photo');
  return { over, leave };
};
