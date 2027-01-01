const section = document.querySelector('section');
const pass = location.hash.slice(1);
history.replaceState(null, '', '/');
const element = (name, text) => {
  const el = document.createElement(name);
  el.textContent = text;
  return el;
};
let guest, timer, revision, busy = false;
async function play(choice) {
  if (busy) return;
  busy = true;
  clearTimeout(timer);
  try {
    const body = guest ? { guest, revision, action: choice ? 'move' : 'read', choice } : { pass };
    const res = await fetch(guest ? '/play' : '/join', { method: 'POST', credentials: 'omit',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error();
    const data = await res.json();
    guest ??= data.guest;
    const v = data.view;
    if (revision !== v.revision || data.conflict) {
      revision = v.revision;
      section.replaceChildren(element('small', v.business + ' · ' + v.role), element('h1', v.title),
        element('strong', v.choices.length ? 'Your turn' : 'Waiting for ' + v.turn + ' on the other device'), element('p', v.text));
      if (data.conflict) section.append(element('p', 'The exercise changed. Review this step again.'));
      if (v.photo) {
        const image = new Image();
        image.alt = 'Practice portrait';
        image.src = '/portrait.jpg';
        section.append(image);
      }
      for (const { id, label } of v.choices) {
        const button = element('button', label);
        button.onclick = () => play(id);
        section.append(button);
      }
    }
    timer = setTimeout(() => play(), 1200);
  } catch {
    section.replaceChildren(element('h1', 'Ask for a new code'), element('p',
      'This invitation was used, the exercise ended or the connection was lost. Check that both devices are on the same Wi-Fi.'));
  } finally { busy = false; }
}
void play();
