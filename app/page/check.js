import { wear } from './ui.js';

wear({});
const proof = location.hash.slice(1), confirm = document.querySelector('button');
addEventListener('hashchange', () => { if (location.hash) location.reload(); });
history.replaceState(null, '', location.pathname);
const other = document.querySelector('input');
const finish = (text) => { document.querySelector('p').textContent = text; other.parentElement.remove(); confirm.remove(); };
const expired = 'The link expired or has already been used. Ask for a fresh test.';
if (!proof) finish(expired);
confirm.addEventListener('click', async () => {
  confirm.disabled = true;
  const result = await fetch('./confirm-device', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ proof, page: location.href, other: other.checked }), signal: AbortSignal.timeout(12000) }).then((r) => r.json()).catch(() => null);
  if (result?.ok) finish('Customer link confirmed. You can close this tab.');
  else if (result?.why === 'expired') finish(expired);
  else { document.querySelector('p').textContent = 'Could not reach the business. Check your connection and try again.'; confirm.disabled = false; }
});
