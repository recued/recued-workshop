/** A shared invitation is write-only. Even its receipt says nothing about other signups. */
import { newTap } from '../fields.js';
import { button, h, icon, working } from '../ui.js';

export const pictureOf = async (file) => {
  if (!file || file.size > 25_000_000 || !/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) return null;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas'), scale = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.87);
  } catch { return null; } finally { URL.revokeObjectURL(url); }
};

const messages = {
  ready: 'One clear face detected. You can check in.',
  none: 'No face detected. Face the camera in good light and try again.',
  many: 'More than one face detected. Take a closer selfie with just you in the frame.',
  edge: 'Your face is cut off. Centre your whole face in the picture.',
  small: 'Your face is too small. Move closer and take another picture.',
  light: 'Try softer light from in front of you. Avoid shadows and glare.',
  blur: 'Your selfie looks blurry. Hold the camera steady and try again.',
  unreadable: 'Choose a clear picture under 25 MB.',
  link: 'Check-in has closed.',
  busy: 'The checker is busy. Try again in a moment.',
  offline: 'Could not check your selfie. Try again or ask staff to check you in.',
};

export const signup = ({ consent, welcome, selfieCheck }, submit, check) => {
  const el = h('div', { class: 'album-signup' }), tap = newTap();
  const field = (label, control) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), control);
  const name = h('input', { type: 'text', required: true, maxlength: 100, autocomplete: 'name' });
  const email = h('input', { type: 'email', required: true, maxlength: 254, autocomplete: 'email' });
  const yes = h('input', { type: 'checkbox', required: true });
  const photo = h('input', { type: 'file', accept: 'image/*', capture: 'user', required: true });
  const picture = h('img', { class: 'album-reference', alt: 'Your reference picture' });
  const error = h('p', { role: 'alert', class: 'album-error' });
  const status = h('p', { role: 'status', class: 'selfie-status' });
  const again = button('Retake selfie', () => photo.click(), { icon: 'camera' });
  const retry = button('Check again', () => void assess(), { hidden: true });
  const choose = h('div', { class: 'selfie-choose' }, field('Reference selfie', photo),
    h('p', { class: 'help' }, selfieCheck ? 'Use a clear picture with just you in it. After you agree, the event computer checks it before saving.' : 'Use a clear picture with just you in it.'));
  const preview = h('div', { class: 'selfie-preview', hidden: true }, picture, h('div', {}, status, again, retry));
  let ready = null, attempt = 0, approved = false;
  const show = (code) => {
    approved = code === 'ready';
    send.disabled = !approved;
    status.className = `selfie-status ${approved ? 'success' : 'warning'}`;
    status.textContent = messages[code] ?? messages.offline;
    retry.hidden = !['offline', 'busy'].includes(code);
  };
  const assess = async () => {
    const turn = ++attempt;
    approved = false; send.disabled = true; retry.hidden = true;
    status.className = 'selfie-status';
    if (!yes.checked || !ready) { status.textContent = 'The event computer checks your selfie once you agree.'; return; }
    const data = await ready;
    if (turn !== attempt || !data || !yes.checked) return;
    status.textContent = 'Checking your selfie on the event computer…';
    const got = await check({ tap, photo: data.split(',')[1], consent: true });
    if (turn === attempt && yes.checked) show(got?.quality || got?.why || 'offline');
  };
  if (selfieCheck) yes.onchange = () => void assess();
  photo.onchange = async () => {
    const image = pictureOf(photo.files[0]); ready = image; preview.hidden = true;
    choose.hidden = false; error.textContent = '';
    if (selfieCheck) void assess();
    const result = await image;
    if (image !== ready) return;
    error.textContent = result ? '' : 'Choose a readable picture under 25 MB.';
    if (result) { picture.src = result; preview.hidden = false; choose.hidden = true; }
  };
  const send = button('Check in', async () => {
    await working(send, async () => {
      if (![name, email, photo, yes].every((field) => field.reportValidity())) return;
      if (!name.value.trim()) { name.focus(); return; }
      const turn = attempt;
      const data = await ready;
      if (turn !== attempt || (selfieCheck && !approved)) return;
      if (!data) { error.textContent = 'Choose a clear picture of yourself.'; return; }
      error.textContent = 'Checking in…';
      const controls = [name, email, yes, photo, again];
      for (const control of controls) control.disabled = true;
      const got = await submit({ tap, name: name.value.trim(), email: email.value.trim(), photo: data.split(',')[1], consent: yes.checked });
      for (const control of controls) control.disabled = false;
      if (got?.quality && !got.ok) { error.textContent = ''; show(got.quality); return; }
      if (!got?.ok) { error.textContent = got?.why === 'link' ? 'Check-in has closed.' : 'Could not check you in. Check your details and try again or ask staff.'; return; }
      ready = null; picture.removeAttribute('src'); photo.value = '';
      el.replaceChildren(icon('check'), h('h1', {}, 'Checked in'), h('p', {}, welcome));
    });
    if (selfieCheck) send.disabled = !approved;
  }, { kind: 'main large', disabled: selfieCheck });
  el.append(h('h1', {}, 'Check in for photos'), field('Name', name), field('Email', email), choose,
    h('label', { class: 'field check' }, yes, h('span', {}, consent)), preview, error, send);
  return { el };
};

export const gallery = ({ pictures }, here) => {
  const el = h('div', { class: 'album' }, h('h1', {}, 'Your photos'),
    h('p', { class: 'help' }, pictures.length ? 'Save the photos you like. Please keep this link private.' : 'No pictures are available on this link.'),
    h('div', { class: 'album-gallery' }, pictures.map(({ id, caption }, i) => {
      const url = `${here}/p/${encodeURIComponent(id)}`;
      return h('figure', {}, here && h('a', { href: url, target: '_blank', rel: 'noreferrer' }, h('img', { src: `${url}/small`, alt: caption || `Photo ${i + 1}`, loading: 'lazy' })),
        caption && h('figcaption', {}, caption), here && h('a', { class: 'button', href: url, download: `photo-${i + 1}.jpg` }, 'Save photo'));
    })));
  return { el };
};
