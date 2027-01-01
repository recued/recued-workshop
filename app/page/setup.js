/** The setup page. It puts the app in place with one press, after it has listed all that the press does, and later it is where the owner
 *  makes the app their own. Its words are its own and always these: the shop's own words come from a layout, and here there may be none. */
import { isDay, makeFormat, typedNumber } from './format.js';
import { button, copyText, group, h, icon, note, sheet, wear, working } from './ui.js';
import { WORDS, makeSay } from './words.js';
import { maintenancePanel } from './maintenance-setup.js';
import { albumSetup } from './album-setup.js';
import { reviewChange } from './team-setup.js';
import { onboarding } from './onboarding.js';
import { forgetGuide, installGuide, setupSteps } from './setup-guide.js';
import { appearanceFields } from './appearance.js';
import { setupAssistant } from './setup-assistant.js';
import { workshopApps } from './apps-setup.js';
import { practiceChannel } from './sample-setup.js';
import { workshopManager } from './manager-setup.js';

const commands = JSON.parse(document.body.dataset.commands);
/** The Mac app is opened, anything else is run. A Mac calls a program without a window by the app it belongs to, or else by who made Node.js, or only “node”. */
const mac = commands.desktop === 'mac', runs = `${mac ? 'open' : 'run'} “${commands.setup}”`, Runs = `${mac ? 'Open' : 'Run'} “${commands.setup}”`, its = mac ? 'in your Applications folder' : 'in its folder', self = mac ? '“Recued Workshop”' : '“node”';
const root = document.querySelector('#app'), page = h('main', { class: 'setup' });
/** What this window opened the setup with. It is kept for this address alone, so nothing else on the computer is ever sent it, and only until
 *  the window is closed. */
const KEPT = 'setup';
let token = null; try { token = sessionStorage.getItem(KEPT); } catch { /* then a reload asks for the link again */ }
const keepToken = (value) => { token = value; try { sessionStorage.setItem(KEPT, value); } catch { /* as above */ } };
const plain = makeSay({}), ask = async (path, body, method = body === undefined ? 'GET' : 'POST') => fetch(`/api/setup${path}`, { method, headers: { ...(token ? { 'x-setup': token } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  .then((reply) => reply.json(), () => ({ ok: false, why: 'offline' })).catch(() => ({ ok: false, why: 'app' }));
practiceChannel(body => ask('/practice-room', body));
/** Whether nobody on the way can read what is typed here: the page is open on the app's own computer, or came over https. */
const isPrivate = location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

let state = null;
/** Where the app writes what it has to say. It has a window only while somebody started it in one. */
const saysWhat = () => (state === null ? 'Its window says what, or its file “app.log” when it has none.' : state.said ? `The file ${state.said} says what.` : 'Its window says what.');
/** Why something did not work, and what to do about it. */
const WHY = {
  staff_here: 'Remote staff access needs Recued and Workshop on this computer. Connect to the local Recued first.',
  staff_code: 'Make a new personal code under People and screens, then choose a remote code.',
  staff_cleanup: 'Remote access is blocked here. Reconnect to Recued and finish removing the staff address.',
  staff_unavailable: 'Workshop could not verify its staff address. Check the hostname and public port in Recued, then try again.',
  silent: 'Recued did not answer. Start it, then try again.',
  missing: 'Workshop could not find Recued yet. Finish installing it on this computer, then select Check again. You can also connect with a pairing code.',
  recued_changed: 'Workshop could not start the installation. Reload this page to check for an existing Recued.',
  recued_address: 'Recued gave a different address. Workshop did not connect. Refresh the status or use a pairing code for the server you want.',
  command: 'Recued is on this computer, but it gave no pairing code. Run “recued status” in a terminal to see what it needs, then try again.',
  stranger: (port) => `At port ${port} on this computer, where Recued should be, a program of another account answers. So nothing was sent there. Close that program and start Recued. If it is your Recued, and runs in another account or as administrator, use its https address.`,
  unknown: (port) => `This computer does not say whose program answers at port ${port}, where Recued should be. So nothing was sent there. Use Recued’s https address: its certificate says who answers.`,
  sent_on: (url) => `This address only sends one on to ${url}. Write that one.`,
  code: 'This needs a pairing code. On the computer Recued runs on, run “recued pair”.',
  code_wrong: 'Recued does not take this code. Each one works once, for 15 minutes. Run “recued pair” for a new one.',
  new: 'This Recued is new, and nobody has opened it yet. Run “recued pair”, open the link it shows, and keep the 24 words it gives you. Then come back here and press the button again.',
  old: 'This Recued is too old for the app. Update it in Recued, under Settings → Updates, then try again. If it asks twice, choose “Confirm update”, then “Update anyway (major)”.',
  unpublished: (pack) => `Recued’s marketplace does not have what this app needs of “${pack}” yet, so nothing was installed.`,
  other_pack: (pack) => `There is a pack called “${pack}” that is not from the makers of this app, so it was not used, and nothing was installed.`,
  level: (pack) => `The pack “${pack}” was in your Recued already, and it may only read there. In Recued, install it again with “Read + write”, then try again.`,
  pack: 'Recued did not install the pack.', app_older: 'Recued has a newer pack than this app knows. Update the app, then try again.', pack_older: (pack) => `The pack “${pack}” in your Recued is older than this app needs. Update it in Recued, then try again.`,
  not_connected: (service, pack) => `${service} is not connected in your Recued yet. Open the pack “${pack}” there, and under “Access” set up a new connection. Then press the button again.`,
  allow: (service, pack) => `${service} has to allow something for “${pack}”. Turn it on where it is among the settings: it says there what that is.`,
  which_connection: (service, pack) => `Your Recued has more than one connection for ${service}. Open the pack “${pack}” there, choose the one for your shop under “Access”, then press the button again.`,
  account: (service, pack) => `${service} does not let your Recued in any more. Open the pack “${pack}” there, and under “Access” connect it again. Then try again.`, no_answer: (service) => `${service} did not answer, or gave no reason. Try again in a moment.`,
  other_connection: (url) => `Your Recued has a connection called “shop-app” already, and it leads to ${url}, not to this app. Delete it there under “Connections” if nothing needs it, then press the button again.`,
  app_unreached: (url) => `Recued does not get through to this app at ${url}, so it cannot fetch the files, and nothing was turned on. If Recued runs on another computer, both have to be in the same network, and no firewall between them. Then try again.`,
  often: 'Too many tries. Wait a minute.', address: 'This is not an address. Write it like 192.168.1.5:7717.', pass: `This link was used already, or is older than ten minutes. ${Runs} for a new one.`,
  here: `Until the app is installed, only its own link opens this page. ${Runs} on the app’s computer.`, not_private: 'Somebody could read along here. Open this page on the app’s own computer, or at an address with https.',
  closed: `The setup is closed. Nobody used it for 15 minutes, or it was opened in another window. ${Runs} to open it again.`,
  busy: 'The app is being installed right now, in another window.', already: 'The app is installed already. Load this page again.', not_yet: 'The app is not installed yet. Load this page again.', industry: 'This app does not know that industry any more. Load this page again.', stopped: 'The app was stopped before it was through.',
  taken: 'Somebody has this name already. Add a letter, so people can tell them apart.', name: 'Write their name.', job: 'Choose what they do.', person: 'They are not on the list any more.',
  number: (label) => plain('not_a_number', { what: label }), not_https: 'Write the whole address. It has to start with https://', unreached: 'This computer cannot reach that address.', other_door: 'Something answers there, but it is not this door of the app. Check which port the address leads to.',
  port: (port) => `Another program on this computer has port ${port} on your network, so the app could not open there. Close that program, then try again.`,
  draft_waits: 'A draft of the layout waits. Publish it or throw it away first, under “Words, stages and lists”.', not_json: 'There is no JSON object in this. Ask the AI for the changes as one JSON object, and paste all of it.', logo: 'Choose an SVG, PNG or JPG of at most 400 KB.',
  offline: `The app does not answer. “${commands.start}”, ${its}, starts it again.`, app: () => `Something went wrong in the app. ${saysWhat()}`, no_list: 'This computer did not let the app do that.',
  no_tailscale: 'There is no Tailscale on this computer yet. Install it and sign in.', tailscale_out: 'Tailscale is on this computer, but it is turned off or nobody is signed in there. Open it, and sign in.',
  tailscale_silent: 'Tailscale does not answer on this computer. Open it, then look again.', tailscale_full: 'Tailscale has three ports for the internet, 443, 8443 and 10000, and something is on each of them. Take one off there first.',
  funnel_allow: 'Tailscale wants you to allow Funnel first, once. Do that on its page. Then press again.', funnel: 'Tailscale did not do it.',
  not_a_name: 'This is not a name that customers can open. Write it like offers.example.com.', name_in_use: 'Your staff’s phones or Recued itself use this name. Caddy needs another one.',
  name_program: 'This name opens another program. It has no paths of Recued’s. Choose a name that opens Recued.', update_recued: 'Update Recued first.',
  paths_full: 'Reception has no room for another path. Take one out in Recued, then try again.', plan_changed: 'Something changed in Recued after you read the steps. Read them again before you press.',
  check_reception: 'The app could not take everything back. Check the paths, the switch for Reception and the setting for your router in Recued.',
  name_waits: 'Recued has no certificate for this name yet. Look there, under Settings → Server → Hostnames, what it waits for. Then try again.',
  leads_nowhere: (to) => `This name leads nowhere yet. Where you got it, add an entry of the kind “A” that leads to ${to ?? 'the internet address of your shop'}. It can take an hour until everybody knows it.`,
  leads_inside: (address) => `This name leads to ${address}, which is an address inside your own network. Where you got the name, let it lead to the internet address of your shop.`,
  leads_elsewhere: (address, shop) => `This name leads to ${address}, and your shop is at ${shop} on the internet. Where you got the name, change its entry of the kind “A” to that.`,
  no_own_address: 'Your internet provider gives your shop no address of its own on the internet, so nobody can come in this way. Ask them for one: a “public IPv4 address”. Or take Tailscale or Cloudflare.',
  router_behind: 'There is another router in front of yours, often the box from your internet provider. That one has to lead the ports 443 and 80 to yours.',
  router_silent: 'Your router did not say that it lets customers in. Many do, once “UPnP” is turned on in their settings.', router_refuses: 'Your router said no to letting customers in.',
  router_forever: 'Your router would let customers in only for good, also when the app is gone. So the app did not have it do that.',
  router_taken: (who, port = 443) => `In your router, port ${port} leads ${who ? `to ${who}` : 'somewhere else'} already. The app changes nothing there that somebody else has set.`, router_old: (address) => `Your router leads customers to ${address}, and this computer has another address now.`,
  port_busy: (port) => `Another program on this computer has port ${port}. Close it, then try again. If that is Recued, because it is open to the internet itself: add the name in Recued first, under Settings → Server → Hostnames. Then Recued opens both.`,
  port_denied: (port) => `This computer does not let your account open port ${port}.`, recued_port: (port) => `Recued could not open port ${port} for customers.`, recued_apart: 'At this name, Recued does not open your customers’ page. Check the path and whether Reception is open to the internet in Recued. Then try again.',
  no_caddy: 'The makers of Caddy have none for this kind of computer.', caddy_fetch: 'Caddy did not come through. See whether this computer is online, then try again.', caddy_ended: 'Caddy did not start, or broke off.',
  caddy_other: 'What came is not the Caddy that this app knows, so it was thrown away. Try again. If this happens again, something on the way changes what you download.',
  authority_silent: 'Let’s Encrypt, which gives the certificate, did not answer. See whether this computer is online, then try again.', certificate_late: 'Let’s Encrypt gave no answer in time. Try again.', certificate_old: 'The certificate is about to end, and could not be renewed. When it ends, your customers see a warning in place of the page.',
  not_let_in: 'Let’s Encrypt tried this name from the internet and did not get in, so your customers would not either. See whether the name leads to your shop, the router leads on to this computer, and the firewall here, if there is one, lets “Node.js” in: that is this app.',
  name_nowhere: 'On the internet, this name leads nowhere yet. Where you got it, add an entry of the kind “A” with the internet address of your shop. It can take an hour until everybody knows it.', other_there: 'At this name, something else answers on the internet, not this computer. See where the name and your router lead.',
  name_forbids: 'The entries of this name (one of the kind “CAA”) do not let Let’s Encrypt give a certificate for it. Allow letsencrypt.org there.', too_often: 'Let’s Encrypt has seen too many tries for this name. Wait an hour, then try again.', no_certificate: 'Let’s Encrypt gave no certificate for this name.',
  funnel_denied: 'Tailscale does not let your account on this computer do that. On a Mac or on Windows, use an account that manages the computer. On Linux, “sudo tailscale set --operator=$USER” lets this one.',
};
const reason = ({ why, say, pack, outside }) => { const text = WHY[why]; return typeof text === 'function' ? text(say, pack ?? outside) : why === 'said' || why === 'layout' ? say : text === undefined ? say ?? WHY.app() : say ? `${text} It says: ${say}` : text; };
const STEPS = { connect: 'Connecting to Recued', recued: 'Checking that Recued is new enough', packs: 'Installing the packs', screens: 'Making the key for the screens', customers: 'Making the key for customers’ pages', you: 'Making your key', first: 'Preparing the first day', app: 'Starting the app', by_itself: 'Making it start by itself' };
/** What a Mac says or asks about a program without a window. */
const ASKS = {
  background: mac ? 'Your Mac tells you that “Recued Workshop” can run in the background: that is this app.' : 'Your Mac tells you that software from “Node.js Foundation”, or “node”, can run in the background: that is this app.',
  folder: mac ? 'It may ask whether “Recued Workshop” may open the folder it is in. Allow that, or move it into your Applications folder.' : 'It may ask whether “node” may open the folder the app is in. Allow that, or move that folder out of Documents, Desktop or Downloads.',
  network: `Recued is on another computer, so it may ask whether ${self} may find devices on your network. Allow that: otherwise the app does not reach Recued.`,
  router: `The app asks your router to let customers in, so it may ask whether ${self} may find devices on your network. Allow that: otherwise the app does not reach the router.`,
};

/** `left`: the person closed the question for a code, and knows that nothing happened. What did not work may have left something on in Recued:
 *  that has its own place on the page, so the rest is not drawn anew. Somebody may have typed there. */
const refuse = (got) => {
  const more = state !== null && got.unfinished?.length > state.unfinished.length; if (state !== null && got.unfinished) keepLeft(got);
  if (got.why === 'closed') closed(got); else if (!['left', 'allow'].includes(got.why)) note(more ? `${reason(got)} Something it had made is still on in Recued: see the top of this page.` : reason(got), 'danger');
};
/** Asks the app, and for a pairing code first when it needs one: with Recued on another computer, nobody but the owner can get it. */
const wantsCode = (got) => ['code', 'command'].includes(got?.why);
const asked = async (path, body) => {
  const got = await ask(path, body); if (got.ok || !wantsCode(got)) return got;
  const connected = await sheet('Recued wants to know it is you', (close) => h('div', { class: 'form' }, h('p', {}, WHY[got.why]), codeForm('Connect', '/recued', () => close(true), { where: !state?.installed && !inManager() })));
  return connected ? ask(path, body) : { ok: false, why: 'left' };
};
/** Runs what a button asks for. `then` gets the answer when it worked. */
const does = (el, path, body, then) => working(el, async () => { const got = await asked(path, typeof body === 'function' ? body() : body); if (!got.ok) { refuse(got); return got; } await then?.(got); return got; });
const field = (id, label, input, help) => { input.id = id; return h('div', { class: 'field' }, h('label', { for: id }, label), input, help && h('p', { class: 'help' }, help)); };
const part = (title, ...inside) => h('section', { class: 'part' }, h('h2', {}, title), ...inside);
/** One thing that can be changed. It is asked for only when it is opened. */
const fold = (title, says, fill) => { const body = h('div', { class: 'fold-body' }), el = h('details', { class: 'fold' }, h('summary', {}, h('span', {}, h('strong', {}, title), says && h('span', { class: 'help' }, says)), icon('next')), body); let filled = false;
  el.addEventListener('toggle', async () => { if (!el.open || filled) return; filled = true; body.replaceChildren(h('p', { class: 'help' }, 'One moment…')); const inside = await fill(() => { filled = false; el.open = false; }); if (inside === null) { filled = false; el.open = false; } else body.replaceChildren(...[inside].flat()); }); return el; };
const maintenance = (report) => state.maintenance && fold(state.installed ? 'Business health and backups' : 'Move from another computer',
  'Check local files, make a backup or preview a restore.', () => maintenancePanel({ installed: !!state.installed, asked, refuse, load, report }));
const show = (...inside) => { page.replaceChildren(...inside.flat().filter(Boolean)); root.replaceChildren(page); };

/** Where Recued is and a code from it, for a Recued on another computer. */
const codeForm = (label, path, then, { where = true, failed = refuse, request = ask } = {}) => {
  const url = h('input', { type: 'text', placeholder: '192.168.1.5:7717', value: nearby(state?.recued.url ?? '') ? state?.recued.url ?? '' : '', autocomplete: 'off', spellcheck: 'false' }), code = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'characters' });
  const go = button(label, () => void working(go, async () => { const got = await request(path, { code: code.value, ...(where ? { url: url.value } : {}) }); if (got.ok) await then(got); else failed(got); }), { kind: 'main' });
  code.addEventListener('keydown', (event) => { if (event.key === 'Enter') go.click(); });
  return h('div', { class: 'form' }, where && field('recued-url', 'Recued’s address', url, 'As it is on your network, or empty for Recued on this computer. Use its https address if it has one: without https, anyone on the network between the two can read what passes, your keys with it.'), field('recued-code', 'A pairing code', code, 'Run “recued pair” on that computer. A code works once, for 15 minutes.'), h('div', { class: 'row' }, go));
};

/** For everyone who is not the owner, and for an owner whose link was used. */
const closed = (got) => {
  if (inManager()) {
    history.replaceState(null, '', '/setup');
    document.title = 'Setup';
  }
  state = null; forgetGuide();
  show(h('h1', {}, 'The app’s setup'), got?.why === 'closed' && got.said && h('p', { class: 'banner info' }, got.said),
    h('p', { class: 'lead' }, 'This page can do in Recued what its owner can, so it opens only for the owner.'),
    part('On the app’s own computer', commands.desktop ? h('p', {}, `Open “${commands.setup}” ${its}.`) : [h('p', {}, 'In a terminal, in the app’s folder, run:'), h('p', { class: 'command' }, commands.setup)], h('p', { class: 'help' }, 'It opens this page for you, once.')),
    got?.installed && !isPrivate && h('p', { class: 'help' }, 'From another device it opens only at an address with https. Here, somebody on the network could read along.'),
    got?.installed && isPrivate && part('Or with a code from Recued', codeForm('Open the setup', '/open', (opened) => { keepToken(opened.token); return load(); }, { where: false })),
    got?.installed && isPrivate && ownKeyFold());
};
const ownKeyFold = () => fold('You have a key from Recued already', 'For a contract you made there yourself. This makes the code its phone scans.', () => ownKey());
const ownKey = () => {
  const key = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false' }), made = h('div', { class: 'share' });
  const kinds = [['phone', 'A phone'], ['desk', 'A desk'], ['wall', 'A wall screen']].map(([name, label], i) => { const input = h('input', { type: 'radio', name: 'as', value: name, checked: i === 0 }); return { name, input, el: h('label', {}, input, label) }; });
  const make = button('Make the code', () => void working(make, async () => {
    if (key.value.trim() === '') { key.focus(); return; }
    const as = kinds.find((kind) => kind.input.checked).name;
    const got = await fetch('/api/qr', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: key.value.trim(), as }) }).then((reply) => reply.json(), () => ({ ok: false, why: 'offline' }));
    if (!got.ok) { made.replaceChildren(); note(got.why === 'key' ? 'Recued does not know this key, or it was turned off.' : reason(got), 'danger'); return; }
    made.replaceChildren(...scan(got), h('p', { class: 'help' }, got.screens.length > 0 ? `It opens: ${got.screens.join(', ')}.` : 'Nothing is turned on for this key yet. Turn recipes on in Recued, on its contract.'),
      // A wall screen is nobody. Anyone else has to be on the shop's list before they can change a thing.
      ...(as !== 'wall' && !got.names ? [h('p', { class: 'banner warning' }, icon('warn'), h('span', {}, 'This key cannot say whose it is. Turn on “Set up this phone” for it in Recued: until then, whatever they change is refused.'))] : []));
  }), { kind: 'main' });
  key.addEventListener('keydown', (event) => { if (event.key === 'Enter') make.click(); });
  return [field('key', 'The key', key), h('div', { class: 'field' }, h('span', {}, 'What is it for?'), h('div', { class: 'choices' }, kinds.map((kind) => kind.el))), h('div', { class: 'row' }, make), made];
};

/** The code for one device. Whoever scans it is that person, so it is on the screen only until it was used. */
const nearby = (link) => !/^https?:\/\/(localhost|127\.)/.test(link);
const scan = ({ link, svg }) => [...(nearby(link) ? [h('img', { class: 'qr', alt: 'The code to scan', src: `data:image/svg+xml,${encodeURIComponent(svg)}` }), h('p', {}, 'Scan this with the phone’s camera. Whoever scans it can do what this key may do, so show it only to them.')]
  : [h('p', {}, 'Only this computer can open the app. You can connect phones later.')]), h('div', { class: 'row' }, h('a', { class: 'button', target: '_blank', rel: 'noopener', href: `/${link.slice(link.indexOf('#')).replace('&as=phone', '&as=desk')}` }, 'Open it on this computer'))];
const device = ({ name, as, ...made }) => {
  const shown = h('div', { class: 'part' }, ...scan(made), h('p', { class: 'help' }, !nearby(made.link) ? 'This link works for 15 minutes. Select Done after opening the app to end the link.' : 'The code works for 15 minutes, or until you press “Done” or close the setup. It is for one person, on one phone or more. When a phone is lost, make a new code below: then the lost one is signed out.'));
  if (state.remote?.running && as !== 'wall') {
    const code = button('Make a remote code', () => does(code, '/remote/code', {}, ({ svg }) => {
      shown.replaceChildren(
        h('h3', {}, 'Use this device away from work'),
        h('img', { class: 'qr', alt: 'One-use remote code', src: 'data:image/svg+xml,' + encodeURIComponent(svg) }),
        h('p', {}, 'Scan once on the phone, then bookmark the staff page. This code ends with the original code or when you press Done.'),
        h('p', { class: 'help' }, 'Remove a lost phone under Remote staff access. Other devices can keep working.'), code);
      code.textContent = 'Replace remote code';
    }));
    shown.append(code);
  }
  const done = button('Done', () => working(done, async () => {
    const got = await ask('/hide', {}); if (got.ok) { el.remove(); return; } if (got.why === 'closed') { refuse(got); return; }
    // Nobody else needs to see it, and nobody may think that it is over.
    shown.replaceChildren(h('p', { class: 'banner warning', role: 'alert' }, icon('warn'), h('span', {}, `${reason(got)} So the code may still work, for up to 15 minutes after it was made. Press “Done” again to end it.`)));
  }), { kind: 'quiet' });
  const el = h('section', { class: 'part device code' }, h('h2', {}, name === 'Owner' ? (nearby(made.link) ? 'Your phone' : 'Open your app') : as === 'wall' ? `The screen “${name}”` : `${name}’s phone`), shown, h('div', { class: 'row' }, done)); return el;
};

/** What was made in Recued just before something stopped. Nobody was given a key to it, and the next thing that needs Recued turns it off by itself.
 *  What was made in another Recued only its owner can turn off, there. `press`: whether there is a button for it, and not something else on the
 *  page that does it as well. */
const left = h('div', { class: 'slot' }); let pressed = true;
const leftOn = (press = pressed) => {
  pressed = press; const here = state.unfinished.filter((one) => !one.elsewhere), quoted = ({ name }) => (name === '' ? 'a contract' : `“${name}”`);
  const box = (title, says, ...row) => h('section', { class: 'part device' }, h('h2', {}, title), h('p', {}, says), row.some(Boolean) && h('div', { class: 'row' }, row));
  const off = button('Turn it off now', () => does(off, '/tidy', {}, async ({ off }) => { if (off > 0) note('Turned off', 'success'); await load(); }), { kind: 'main' });
  const looked = (label, body) => { const el = button(label, () => does(el, '/looked', body, keepLeft)); return el; };
  left.replaceChildren(...[
    here.length > 0 && box('Something was left on in Recued', `Something stopped before it was finished, and what it had just made there is still on: ${here.map(quoted).join(', ')}. Nobody was given a key to it. It is turned off as soon as this page reaches Recued.`, press && off),
    ...state.unfinished.filter((one) => one.elsewhere).map((one) => box('Something is on in another Recued', `Something stopped before it was finished in the Recued at ${one.elsewhere}, and this page works with another one now. Open Contracts there, and revoke ${quoted(one)}.`, looked('I revoked it', { contract_id: one.contract_id }))),
    state.damaged && box('The app lost track of what it left on', 'A file of the app’s was damaged. It said what was still on in Recued after something had stopped halfway. Look there yourself, under Contracts, and revoke what this app made and nobody uses, such as a second “Owner”.', looked('I have looked', {})),
  ].filter(Boolean));
  return left;
};
const keepLeft = ({ unfinished, damaged }) => { Object.assign(state, { unfinished, damaged }); leftOn(); };
/** Every key and its recipe list can be inspected before the only install button. */
const review = (kit, setup) => {
  const [first] = kit.jobs;
  const item = (title, ...more) => h('li', {}, h('strong', {}, title), ...more);
  const names = (list) => h('details', {}, h('summary', {}, `View allowed actions (${list.length})`), h('span', { class: 'help' }, list.join(' · ')));
  return part('What Workshop will do', h('ol', { class: 'does' },
    item(`Puts ${kit.packs.length === 1 ? 'a pack' : `${kit.packs.length} packs`} on your Recued.`, h('span', { class: 'help' }, `${kit.packs.join(' · ')}. They may read, add and change their own records, which stay in your Recued. They delete nothing. ${kit.mails.map((name) => `“${name}” can also send email, once you have chosen a mailbox for it. `).join('')}${kit.notifies.map((name) => `“${name}” can also send you notifications in Recued. `).join('')}AI in your Recued can use these packs. You can turn that off under Contracts in Recued.`)),
    item('Gives screens their own key.', names(kit.screens)),
    kit.customers.length > 0 ? item('Gives customer pages their own key.', names(kit.customers)) : '',
    item(`Makes a key for you, for the job “${first.name}”.`, names([...first.recipes, ...(first.grants ?? [])])),
    kit.sharing ? item(first.says, h('span', { class: 'help' }, 'Workshop approves its own screens and sign-in in advance. Campaign access starts off.')) :
    item('Approves these actions in advance.', h('span', { class: 'help' }, 'Each key can run its listed actions without asking you. You can revoke this permission in Recued at any time.')),
    setup.network ? item('Opens the app to phones on this network.', h('span', { class: 'help' }, `Phones will use ${setup.network}. This address uses unencrypted HTTP. Anyone on the network could read the traffic or act as a staff member. Keep customers on separate Wi-Fi. If your computer asks, allow Node.js on your private network only. Windows may ask for administrator approval.`)) : item('Starts the app on this computer.', h('span', { class: 'help' }, 'Staff phones cannot connect yet. You can allow them later in setup.')),
    kit.sharing ? item('Share a campaign when you’re ready.', h('span', { class: 'help' }, kit.sharing)) :
    kit.starts ? item('Prepares the first day.', h('span', { class: 'help' }, kit.starts)) : '',
    setup.start ? item('Starts the app whenever you sign in to this computer.', h('span', { class: 'help' }, ['It then needs no window. You can turn that off later.', ...state.by_itself.asks.map((one) => ASKS[one])].join(' '))) : '',
    item('Keeps photos and videos on this computer.', h('span', { class: 'help' }, `In ${state.pictures}. Recued’s backup does not have them, so put this folder in yours.`))));
};
// Keep Back and competing connection buttons out of a request already in flight.
const request = async (...args) => {
  page.inert = true;
  try { return await ask(...args); } finally { page.inert = false; }
};
const finishSetup = async (later = false) => {
  const got = await request('/close', {});
  if (!got.ok) { refuse(got); return; }
  const { gone } = got;
  const installed = inManager() || state?.installed;
  forgetGuide();
  show(h('h1', {}, later ? 'Setup saved' : 'The setup is closed'),
    later && h('p', {}, state.apps?.additional ? 'Open Workshop apps on this computer, continue this app and choose Resume setup.' :
      'Open setup again on this computer and choose Resume setup. Reconnect to Recued to continue.'),
    h('p', { class: 'lead' }, gone && 'It is no longer among the devices in your Recued. ', installed && 'The app goes on running.'),
    !gone && h('p', { class: 'banner warning', role: 'alert' }, icon('warn'), h('span', {}, 'Recued did not confirm that the setup is off your devices. Look there, under Settings → Devices, and revoke “Workshop setup” if it is still in the list.')),
    h('p', {}, `To open it again, ${runs}.`),
    installed && h('div', { class: 'row' }, h('a', { class: 'button main', href: '/' }, 'Open the app')));
};
const closeSetup = () => h('div', { class: 'row end' }, button('Close the setup', () => finishSetup()));
const choose = (retry) => installGuide({
  apps: state.apps && workshopApps({ ask, reason, refuse }),
  state, fold, maintenance, ask: request, poll: ask, codeForm, reason, refuse, review, retry, finishLater: () => finishSetup(true),
  show: (steps, heading, lead, ...inside) => show(steps, heading, lead, leftOn(true), ...inside, state.recued.connected && closeSetup()),
  install: (go, body) => working(go, async () => {
    const got = await request('/install', body);
    if (got.ok) await load(); else refuse(got);
  }),
});
/** How far it is. The app starts again under this page at the end, so one question without an answer means nothing. */
const watch = async () => {
  for (;;) {
    const { work } = state, at = work.steps.indexOf(work.at), code = wantsCode(work.failed), filled = work.steps.includes('first') && at >= work.steps.indexOf('first');
    const again = async () => {
      const got = await ask('');
      if (!got.ok) { refuse(got); return; }
      state = got;
      choose(work);
    };
    show(setupSteps(3), h('h1', {}, work.failed ? 'It is not installed yet' : 'Installing your app'), work.failed && h('p', { class: 'banner danger', role: 'alert' }, icon('warn'), h('span', {}, reason(work.failed))),
      h('ol', { class: 'steps', 'aria-live': 'polite' }, work.steps.map((step, i) => h('li', { class: i < at || work.done ? 'done' : i === at ? (work.failed ? 'failed' : 'now') : '' }, icon(i < at || work.done ? 'check' : work.failed && i === at ? 'close' : 'waiting'), STEPS[step]))),
      work.failed && at > work.steps.indexOf('packs') && state.unfinished.length === 0 && !state.damaged && h('p', { class: 'help' }, `The keys it had made are turned off again. The packs${filled ? ', and anything it had filled in for the first day,' : ''} stay in your Recued. That does no harm, and the next try goes on with them.`), work.failed && leftOn(!code),
      code && codeForm('Connect and go on', '/recued', again), work.failed && h('div', { class: 'row' }, button('Go back', () => { state.work = null; choose(work); }, { kind: code ? 'quiet' : 'main' })));
    if (!work.running) { if (work.done) await load(); return; }
    await new Promise((done) => setTimeout(done, 500));
    const next = await ask(''); if (next.ok) { state = next; if (next.installed && !next.work?.running) { await load(); return; } } else if (next.why === 'closed') { closed(next); return; }
  }
};

/** Only the owner links or turns off an account. A departing employee may also have
 *  accounts without a link, so the review keeps those visible for a manual check. */
const staffAccess = (turnOff) => {
  const review = button('Review staff access', () => does(review, '/staff-access', {}, ({ accounts }) =>
    sheet('Review staff access', (close) => {
      const entries = new Map(accounts.map((row) => [row.contract_id, row]));
      const status = { active: 'Active employee', former: 'Former employee', removed: 'Profile removed', returned: 'Account predates return' };
      const change = (person) => {
        const code = h('input', { type: 'text', autocomplete: 'off', maxlength: 100 });
        const match = h('div', { class: 'form' });
        let number;
        const lookup = button('Find employee', () => does(lookup, '/staff-link', () => {
          number = code.value.trim(); match.replaceChildren(); return { contract_id: person.contract_id, code: number };
        }, ({ employee }) => {
          if (code.value.trim() !== number) return;
          const link = button('Confirm link', () => does(link, '/staff-link', { contract_id: person.contract_id, code: employee.code, seen: employee.seen }, finish), { kind: 'main' });
          match.replaceChildren(h('strong', {}, `${employee.name} · ${employee.code}`), h('p', { class: 'help' }, `Confirm this employee uses the “${person.name}” account. Permissions stay the same.`), link);
        }));
        code.addEventListener('input', () => match.replaceChildren());
        const finish = async () => { dismiss(); close(); await load(); note('Account link updated.', 'success'); };
        const unlink = button('Remove link', () => does(unlink, '/staff-link', { contract_id: person.contract_id, unlink: true }, finish), { kind: 'quiet' });
        let dismiss;
        return sheet(`Link account “${person.name}”`, (done) => {
          dismiss = done;
          return h('div', { class: 'form' }, field('employee-number', 'Employee number', code), lookup, match,
            person.linked && h('div', {}, h('p', { class: 'help' }, 'Removing the link leaves Workshop access on.'), unlink));
        });
      };
      return h('div', { class: 'form' }, h('p', { class: 'help' }, 'Link each account by employee number. Review former employees and accounts without a link. Only Turn off signs devices out.'),
        h('ul', { class: 'people' }, state.people.filter((p) => state.kit.jobs.find((j) => j.id === p.job)?.as === 'phone').map((person) => {
          const found = entries.get(person.contract_id);
          return h('li', {}, h('span', {}, h('strong', {}, person.name), h('span', { class: 'help' }, jobOf(person.job)),
            h('span', { class: found && found.status !== 'active' ? 'library-error' : 'help' }, found
              ? [status[found.status], found.name, found.code].filter(Boolean).join(' · ') : 'No employee linked')),
            h('div', { class: 'row' }, button(found ? 'Change link' : 'Link employee', () => change(person), { kind: 'quiet' }), turnOff(person, close)));
        })));
    })));
  return review;
};

/** One switch per installed app. No phone gets remote access just by
 * having a local code. Each remote code admits one browser, once. */
const remoteAccess = async () => {
  const remote = state.remote;
  const done = async () => {
    await load();
    const section = page.querySelector('#remote-access');
    if (section) { section.open = true; section.scrollIntoView({ block: 'start' }); }
  };
  const change = (el, path, args) => working(el, async () => {
    const result = await asked(path, args);
    if (!result.ok) { refuse(result); if (result.why === 'staff_cleanup') await done(); return; }
    await done();
  });
  const off = button(remote.cleanup ? 'Finish removing address' : 'Turn off remote access', async () => {
    if (!remote.cleanup && !await sheet('Turn off remote staff access?', (close) => [
      h('p', {}, 'All remote devices will need new codes. Local codes and customer links will keep working.'),
      h('div', { class: 'row end' }, button('Cancel', () => close(false)), button('Turn off', () => close(true), { kind: 'main' })),
    ])) return;
    await change(off, '/remote/off', {});
  });
  if (remote.cleanup) return [h('p', {}, WHY.staff_cleanup), off];
  const got = await asked('/remote');
  if (remote.url) {
    const devices = got.devices ?? remote.devices;
    const list = h('ul', { class: 'people' }, devices.map((one) => {
      const remove = button('Remove device', async () => {
        if (await sheet('Remove this device?', (close) => [
          h('p', {}, `${one.name} will need a fresh remote code on this device. Their other devices will keep working.`),
          h('div', { class: 'row end' }, button('Cancel', () => close(false)), button('Remove', () => close(true), { kind: 'main' })),
        ])) await change(remove, '/remote/revoke', { id: one.id });
      });
      return h('li', {}, h('div', {}, h('strong', {}, one.name), h('p', { class: 'help' }, 'Paired ' + new Date(one.since).toLocaleString())), remove);
    }));
    return h('div', { class: 'form' },
      got.connected ? h('p', {}, 'Workshop verified the staff page here. Test it on a paired phone with Wi-Fi off.') : warned(WHY.staff_unavailable),
      h('p', { class: 'link' }, remote.url),
      h('p', {}, 'Under People and screens, make a personal code and choose Make a remote code. New code signs out that person’s previous devices.'),
      devices.length ? list : h('p', { class: 'help' }, 'No remote devices paired yet.'),
      h('div', { class: 'row' }, button('Refresh devices', done), off));
  }
  if (!got.ok) return h('p', {}, reason(got));
  if (!got.choices.length) return h('p', {}, 'Add a verified HTTPS name for this computer in Recued under Settings → Server → Hostnames. Then reopen setup.');
  return h('div', { class: 'form' },
    h('p', {}, 'Let staff work on mobile data using your existing Recued name and HTTPS port. Only devices paired with a remote code can use the app. Their roles stay the same.'),
    h('p', { class: 'help' }, 'Recued must be reachable at this address. Customer pages, router settings and local access stay as they are.'),
    got.choices.map(({ url, taken }) => {
      const on = button('Enable remote access', () => change(on, '/remote/on', { url }), { kind: 'main' });
      return h('div', {}, h('p', { class: 'link' }, url), taken ? warned('This address is already in use.') : on);
    }));
};
const remoteFold = (remote) => {
  const folded = fold('Remote staff access', remote.cleanup ? 'Finish removing address' : remote.url
    ? remote.running ? 'On · ' + remote.devices.length + ' paired' : 'Check connection'
    : 'Off · Let paired phones work away from the business.', remoteAccess);
  folded.id = 'remote-access';
  return folded;
};

/** People and screens: who has a key, one more of them, a new code for a lost phone, and off for someone who left. */
const jobOf = (id) => state.kit.jobs.find((job) => job.id === id)?.name ?? '';
const people = () => {
  const name = h('input', { type: 'text', maxlength: 60, autocomplete: 'off' }), jobs = state.kit.jobs.map((job, i) => { const input = h('input', { type: 'radio', name: 'job', value: job.id, checked: i === 1 || state.kit.jobs.length === 1 }); return { job, input, el: h('label', { class: 'pick-kit' }, input, h('span', {}, h('strong', {}, job.name), h('span', { class: 'help' }, job.says))) }; });
  const made = async () => { await load(); page.querySelector('.code')?.scrollIntoView({ block: 'start' }); };
  const add = button('Make their code', () => does(add, '/person', () => ({ name: name.value, job: jobs.find((one) => one.input.checked)?.job.id }), made), { kind: 'main' });
  name.addEventListener('keydown', (event) => { if (event.key === 'Enter') add.click(); });
  const turnOff = (person, closeReview) => {
    const off = button('Turn off', async () => {
      if (await reviewChange({ state, ask, person })) {
        await does(off, '/off', { contract_id: person.contract_id }, () => { closeReview?.(); return load(); });
      }
    });
    return off;
  };
  return [
    state.guide?.directory && staffAccess(turnOff),
    state.kit.sharing && h('p', { class: 'help' }, state.kit.sharing),
    h('ul', { class: 'people' }, state.people.map((person) => {
      const again = button('New code', async () => {
        if (!await reviewChange({ state, ask, person, replace: true })) return;
        await does(again, '/code', { contract_id: person.contract_id }, made);
      });
      const enable = button('Enable directory', async () => {
        if (await sheet(`Enable for “${person.name}”?`, (close) => [
          h('p', {}, 'Allow this organiser to use the People Library and Staff Directory, edit employee details and photos, review linked events and manage departures. This leaves account access with the owner.'),
          h('div', { class: 'row end' }, button('Cancel', () => close(false)), button('Enable', () => close(true), { kind: 'main' }))])) {
          await does(enable, '/staff-permission', { contract_id: person.contract_id, confirmed: true }, () => load());
        }
      });
      return h('li', {}, h('span', {}, h('strong', {}, person.name), h('span', { class: 'help' }, jobOf(person.job)),
        state.kit.sharing && h('span', { class: 'help' }, 'Recued contract · ', h('code', {}, person.contract_id))),
      h('div', { class: 'row' }, state.guide?.directory && person.job === state.kit.jobs[0].id && !person.directory && enable, again, turnOff(person)));
    })),
    group('Add someone', field('person-name', 'Their name, or the screen’s', name), h('div', { class: 'kits' }, jobs.map((one) => one.el)), h('div', { class: 'row' }, add)),
    h('p', { class: 'help' }, 'Never let two people share a code: it is what says who did something. For anything finer, open their contract in Recued and turn single recipes on or off.'),
  ];
};

/** A saved number as it would be typed. An amount has two places or none: 62.5 is shown as 62.50. */
/** One of the names another service has, or one it did not list: a long list there is cut off, and the recipe looks the name up anyway. */
const choiceOf = (one, id) => {
  const { value, choices } = one, all = value === '' || choices.some((each) => each.value === value) ? choices : [{ value }, ...choices], typed = h('input', { type: 'text', 'aria-label': `${one.label}: another one`, hidden: true });
  const input = h('select', { onchange: () => { typed.hidden = !other.selected; if (other.selected) typed.focus(); } }, h('option', { value: '' }, '–'), all.map((each) => h('option', { value: each.value, selected: each.value === value }, each.label ? `${each.value} · ${each.label}` : each.value))), other = h('option', { value: '' }, 'Another one…'); input.append(other);
  return { one, input, read: () => (other.selected ? typed.value : input.value), el: h('div', { class: 'field' }, h('label', { for: id }, one.label), Object.assign(input, { id }), typed, one.help && h('p', { class: 'help' }, one.help)) };
};
/** A recipe's own form, with what is saved now. `of`: one of several, or an empty one. */
const formOf = async (i, close, of) => {
  const got = await asked(`/ask?i=${i}${of === undefined ? '' : `&id=${encodeURIComponent(of)}`}`); if (!got.ok) { refuse(got); return null; }
  const inputs = got.fields.map((one) => {
    const id = `ask-${i}-${one.name}`, { type, options, value } = one; if (one.choices?.length > 0) return choiceOf(one, id);
    if (type === 'boolean') { const input = h('input', { type: 'checkbox', id, checked: value === true }); return { one, read: () => input.checked, el: h('div', { class: 'field check' }, input, h('label', { for: id }, one.label), one.help && h('p', { class: 'help' }, one.help)) }; }
    const number = type === 'number', input = options ? h('select', {}, options.map((option) => h('option', { value: option, selected: option === value }, option))) : type === 'long_text' ? h('textarea', { rows: Math.max(3, String(value ?? '').split('\n').length + 1), value: String(value ?? '') })
      : h('input', { type: type === 'date' ? 'date' : 'text', inputmode: number ? 'decimal' : undefined, value: number ? fmt.amount(value) : String(value ?? '') });
    return { one, input, read: number ? () => { const typed = typedNumber(input.value, fmt.decimal); return typed === null ? '' : typed; } : () => input.value, el: field(id, one.label, input, one.help) };
  });
  const save = button('Save', () => {
    const typed = inputs.map(({ one, input, read }) => ({ one, input, value: read() })), wrong = typed.find(({ value }) => value === undefined);
    if (wrong) { wrong.input.focus(); note(WHY.number(wrong.one.label), 'danger'); return undefined; }
    return does(save, '/ask', { i, id: of, values: Object.fromEntries(typed.map(({ one, value }) => [one.name, value])) }, ({ says }) => { note(says ? `Saved. ${says}` : 'Saved', 'success'); close(); });
  }, { kind: 'main' });
  return [h('div', { class: 'form' }, got.unread && h('p', { class: 'banner warning' }, icon('warn'), h('span', {}, reason(got.unread))), inputs.map(({ el }) => el), h('div', { class: 'row' }, save, of !== undefined && button('Back', close, { kind: 'quiet' })))];
};
/** Several of a kind, such as what customers can book: which there are, and one's form in their place. */
const listOf = async (i) => {
  const el = h('div', { class: 'form' });
  const open = async (id) => { const inside = await formOf(i, () => void draw(), id); if (inside !== null) el.replaceChildren(...inside); };
  const draw = async () => {
    const got = await asked(`/ask?i=${i}`); if (!got.ok) { refuse(got); return false; }
    el.replaceChildren(got.rows.length === 0 ? h('p', { class: 'help' }, got.none) : h('ul', { class: 'people' }, got.rows.map(({ id, name, says }) => {
      const press = got.undo ? button(got.undo, () => does(press, '/ask', { i, id, undo: true }, () => draw())) : button('Change', () => working(press, () => open(id)));
      return h('li', {}, h('span', {}, h('strong', {}, isDay(name) ? fmt.date(name) : name), says && h('span', { class: 'help' }, says)), press);
    })), h('div', { class: 'row' }, button(got.add, () => void open(''), { kind: got.rows.length === 0 ? 'main' : 'plain' })));
    return true;
  };
  return await draw() ? [el] : null;
};

/** What needs something else first, such as an AI or a mailbox. It is turned on for everyone with the job at once. What it has to be told is asked here as soon as
 *  it is on. `stays`: the one whose place is open when the page is drawn again, because it asks something now, or was not turned on and says what to do first. */
let stays = null;
/** What the service behind one of them has to allow. Recued asks for the owner's yes to that, so it is read in the form before the second press. */
let allows = null;
const extraForm = async ({ recipe, name, needs, packs = [], mails = [], jobs, grants, on, half }) => {
  const allow = allows?.recipe === recipe ? allows : null; allows = null;
  const i = state.asks.findIndex((one) => one.extra === recipe), form = on && !half && i >= 0 ? await formOf(i, () => {}) : null;
  const turn = (to) => { const press = button(to ? 'Turn it on' : 'Turn it off', async () => { const got = await does(press, '/extra', { recipe, on: to, ...(to && allow && { agreed: allow.wants }) }, () => note(to ? 'Turned on' : 'Turned off', 'success')); if (got === undefined || got.why === 'closed') return; if (got.why === 'allow') allows = { recipe, ...got }; stays = !got.ok || (to && i >= 0) ? recipe : null; await load(); }, { kind: to ? 'main' : 'plain' }); return press; };
  const press = half ? [turn(true), turn(false)] : [turn(!on), allow && button('Not now', () => { stays = recipe; void load(); }, { kind: 'quiet' })];
  const toAllow = allow && h('section', { class: 'plan' }, h('h3', {}, `What ${allow.say} has to allow`),
    h('p', {}, `“${allow.pack}” can ask ${allow.say} for what is listed here, by the names ${allow.say} uses. You allow it there, when you connect ${allow.say} in Recued. Turning this on changes nothing at ${allow.say}.`),
    h('ul', { class: 'wants' }, allow.wants.map((one) => h('li', {}, h('code', {}, one)))));
  return h('div', { class: 'form' }, half && h('p', { class: 'banner warning' }, icon('warn'), h('span', {}, 'This stopped halfway, so some may have it and some not. Press one of the two again.')), form, h('p', {}, needs),
    (half || !on) && packs.length > 0 && h('p', { class: 'help' }, `Turning it on puts ${packs.map((one) => `“${one}”`).join(', ')} on your Recued, ${packs.length === 1 ? 'if it is' : 'where they are'} not there yet.${mails.map((one) => ` “${one}” can also send email, once you have chosen a mailbox for it. This app does not use that.`).join('')}`), h('p', { class: 'help' }, `For everyone with the job ${jobs.map((id) => `“${jobOf(id)}”`).join(' or ')}, now and later. `, grants ? ['Normal approvals apply. ', grants.join(' · ')] : `“${name}” then runs without asking you each time.`), toAllow, h('div', { class: 'row' }, press));
};

const lookForm = () => {
  const editor = appearanceFields(state.design, state.pendingLook), file = h('input', { type: 'file', accept: 'image/svg+xml,image/png,image/jpeg' });
  const brand = state.apps?.design, useLogo = h('input', { type: 'checkbox' });
  useLogo.onchange = () => { if (useLogo.checked) file.value = ''; };
  file.onchange = () => { if (file.files[0]) useLogo.checked = false; };
  const logo = async (data) => { const got = await ask('/logo', { data }); if (!got.ok) { refuse(got); return false; } state.look.logo = data !== null; return true; };
  const save = button('Save', () => void working(save, async () => {
    if (useLogo.checked && !(await logo(brand.logo))) return;
    if (file.files[0] && !(await logo(await new Promise((done) => { const reader = new FileReader(); reader.onload = () => done(reader.result); reader.onerror = () => done(''); reader.readAsDataURL(file.files[0]); })))) return;
    const got = await asked('/look', { appearance: editor.value() }); if (!got.ok) { refuse(got); return; }
    note('Saved. Every screen follows within a minute.', 'success'); await load();
  }), { kind: 'main' });
  const drop = state.look.logo && button('Take the logo away', () => void working(drop, async () => {
    if (await logo(null)) { useLogo.checked = false; file.value = ''; save.click(); }
  }));
  return h('div', { class: 'form' },
    brand && h('div', { class: 'row' }, button('Use business profile', () => editor.useBrand(brand)),
      h('span', { class: 'help' }, 'Preview the name and colour of ' + brand.name + '.')),
    editor.fields, field('look-logo', state.look.logo ? 'Another logo' : 'A logo', file, 'SVG, PNG or JPG.'),
    brand?.logo && h('label', { class: 'field check' }, useLogo, h('img', { width: 40, alt: '', src: brand.logo }),
      h('span', {}, 'Use the business profile logo')),
    h('p', { class: 'help' }, 'Saving publishes the design to all screens using this layout in Recued.'),
    h('div', { class: 'row' }, save, drop));
};

/** A layout can name a recipe the app's own keys may not run. An AI may have written it, so nothing is turned on before the owner has read
 *  what it is. */
const allowMore = async (lacking) => {
  if (lacking.length === 0) return true;
  const list = (who, title) => { const some = lacking.filter((one) => one.who === who); return some.length > 0 && h('div', {}, h('p', {}, title), h('ul', { class: 'problems' }, some.map(({ name }) => h('li', {}, name)))); };
  if (!await sheet('This layout needs more', (close) => h('div', { class: 'form' }, list('screens', 'The screens show nothing for it until their key may run:'), list('customers', 'Customers’ pages need, for anyone who has a link:'),
    h('p', { class: 'help' }, 'If you do not know why it needs this, do not turn it on.'), h('div', { class: 'row end' }, button('Not now', () => close(false)), button('Turn on', () => close(true), { kind: 'main' }))))) return false;
  const got = await asked('/layout/allow', {}); if (!got.ok) { refuse(got); return false; } note('Turned on', 'success'); return true;
};
/** Everything else is one JSON object that any AI can write. */
const layoutForm = async () => {
  const got = await asked('/layout'); if (!got.ok) { refuse(got); return null; }
  const wish = h('textarea', { rows: 3, placeholder: 'We are a small place. Call the first stage “In the yard”, hide the last list, and use Spanish words.' }), pasted = h('textarea', { rows: 5, spellcheck: 'false' }), said = h('div', { 'aria-live': 'polite' });
  const waits = (draft) => said.replaceChildren(draft ? h('div', { class: 'share' }, h('p', { class: 'banner info' }, 'A draft waits. Nobody at work sees it until you publish it.'), h('div', { class: 'row' }, h('a', { class: 'button', target: '_blank', rel: 'noopener', href: `/#/draft/${encodeURIComponent(got.layout)}` }, 'Look at it'), act('publish', 'Publish it', 'main', 'Published. Every screen follows within a minute.'), act('drop', 'Throw it away', 'plain', 'Thrown away')), h('p', { class: 'help' }, 'To look at it, be signed in to the app on this computer.')) : '');
  const act = (what, label, kind, done) => { const el = button(label, () => does(el, '/layout/do', { does: what }, async ({ lacking }) => { note(done, 'success'); if (what !== 'drop') await allowMore(lacking); await load(); }), { kind }); return el; };
  const copy = button('Copy this for your AI', () => void working(copy, async () => { if (await copyText(got.text + wish.value.trim())) note('Copied. Paste it into any AI chat.', 'success'); else note('This browser does not let the page copy.', 'danger'); }), { kind: 'main' });
  const check = button('Keep it as a draft', () => does(check, '/layout', () => ({ changes: pasted.value, note: wish.value }), ({ problems }) => {
    if (problems.length === 0) { pasted.value = ''; waits(true); return; }
    const list = problems.map((problem) => `- ${problem}`).join('\n'), again = button('Copy this for your AI', async () => { if (await copyText(`This cannot be used yet:\n${list}\n\nAnswer with the whole JSON object again.`)) note('Copied', 'success'); });
    said.replaceChildren(h('div', { class: 'share' }, h('p', { class: 'banner warning' }, 'This cannot be used yet:'), h('ul', { class: 'problems' }, problems.map((problem) => h('li', {}, problem))), h('div', { class: 'row' }, again)));
  }), { kind: 'main' });
  const more = got.lacking.length > 0 && button('See what it is', async () => { if (await allowMore(got.lacking)) await load(); });
  waits(got.draft);
  return h('div', { class: 'form' }, more && h('div', { class: 'share' }, h('p', { class: 'banner warning' }, icon('warn'), h('span', {}, 'The layout your shop uses needs something that is not turned on.')), h('div', { class: 'row' }, more)), field('layout-wish', '1. What should be different?', wish), h('div', { class: 'row' }, copy), h('p', { class: 'help' }, 'It copies how a layout is written, what your shop has now, and your wish. There is nothing about your work or your customers in it.'),
    field('layout-answer', '2. Paste what the AI wrote', pasted), h('div', { class: 'row' }, check), said, got.changed && h('div', { class: 'row' }, act('back', 'Bring back the one before', 'quiet', 'The one before is back')));
};

/** The names on the internet: one for customers, one for the shop's own phones. */
const caddy = (name, port, inside) => `${name} {\n${inside ? '\t@outside not remote_ip private_ranges 100.64.0.0/10\n\tabort @outside\n' : ''}\treverse_proxy 127.0.0.1:${port}\n}`;
const caddyText = (door, port) => h('pre', { class: 'command' }, caddy(door === 'customer' ? 'offers.example.com' : 'staff.example.com', port, door === 'staff'));
const addressForm = (door, now, label, help, more) => {
  const url = h('input', { type: 'text', inputmode: 'url', placeholder: door === 'customer' ? 'https://offers.example.com' : 'https://staff.example.com', value: /^https:/.test(now) ? now : '', autocomplete: 'off', spellcheck: 'false' });
  const save = button('Save', () => void working(save, async () => {
    const send = (sure) => ask('/address', { door, url: url.value.trim(), sure }); let got = await send(false);
    if (got.why === 'unreached' && await sheet('This computer cannot reach it', (close) => [h('p', {}, 'It may still work from outside: some routers do not let a computer reach its own name. Try the address on a phone that is not on this network.'), h('div', { class: 'row end' }, button('Cancel', () => close(false)), button('Keep it all the same', () => close(true), { kind: 'main' }))])) got = await send(true);
    else if (got.why === 'unreached') return;
    if (!got.ok) { refuse(got); return; }
    note('Saved', 'success'); await load();
  }), { kind: 'main' });
  return h('div', { class: 'form' }, h('p', {}, help), field(`address-${door}`, label, url, more), h('div', { class: 'row' }, save));
};

const away = (href, label, kind) => h('a', { class: kind && `button ${kind}`, href, target: '_blank', rel: 'noreferrer' }, label);
const steps = (...each) => h('ol', { class: 'does' }, each.map((one) => h('li', {}, one)));
/** The one way that needs nothing of the shop's own. What is next depends on what this computer's Tailscale says now. */
const byTailscale = () => {
  const box = h('div', { class: 'form' }), look = async () => draw(await ask('/tailscale'));
  const again = (label) => { const el = button(label, () => void working(el, look), { kind: 'main' }); return el; };
  const get = (label) => { const el = button(label, () => void working(el, async () => {
    const got = await ask('/tailscale', { on: true }); if (!got.ok) { draw(got); return; }
    await load(); note(got.answers ? `Your customers’ page is at ${got.url}` : 'It is on. It can take ten minutes until it answers.', 'success');
  }), { kind: 'main' }); return el; };
  const off = button('Turn it off', () => void working(off, async () => {
    if (await sheet('Turn this address off?', (close) => [h('p', {}, 'The links your customers have stop working.'), h('div', { class: 'row end' }, button('Cancel', () => close(false)), button('Turn it off', () => close(true), { kind: 'main' }))]) !== true) return;
    const got = await ask('/tailscale', { on: false }); if (!got.ok) { draw(got); return; } await load(); note('Turned off', 'success');
  }));
  const draw = (got) => {
    if (got.why === 'closed') { refuse(got); return; }
    const allow = got.why === 'funnel_allow', says = !got.ok && (allow ? WHY.funnel_allow : reason(got));
    box.replaceChildren(...[says && h('p', { class: 'banner info' }, says),
      got.ok && got.url && h('p', {}, `It is on, at ${got.url}. It works while Tailscale runs on this computer, so let that start with the computer, too.`), got.ok && !got.url && h('p', {}, 'Tailscale is on this computer, and turned on.'),
      h('div', { class: 'row' }, allow ? [away(got.say, 'Open its page', 'plain'), get('Try again')] : !got.ok ? [got.why === 'no_tailscale' && away('https://tailscale.com/download', 'Get Tailscale', 'plain'), again('Look again')] : got.url ? [got.url !== state.customer_url && get('Use this address'), off] : get('Get an address'))].filter(Boolean));
  };
  return async () => { await look(); return [h('p', {}, 'Tailscale is a program of another company. Its “Funnel” gives this page an address that ends in .ts.net and stays the same. It cannot read what passes. Its free plan is not meant for a business, so look at its prices first.'), box]; };
};
/** What somebody sets in the router where the router does not do it for the app. `outside` is the port that customers come to. */
const byHand = ({ address, outside = 443, https, http }) => {
  const here = address ?? 'this computer', as = https === outside && (http === null || http === 80) ? `${http === null ? `port ${outside}` : `the ports ${outside} and 80`} to ${here}` : `port ${outside} to ${here}, port ${https}${http === null ? '' : `, and port 80 to the same address, port ${http}`}`;
  return `By hand: in your router’s settings, often under “port forwarding”, lead ${as}. Have it always give this computer the same address, too.`;
};
const HANDS = ['router_silent', 'router_refuses', 'router_forever', 'router_taken', 'router_old'];
const warned = (text, kind = 'warning') => h('p', { class: `banner ${kind}`, ...(kind === 'danger' ? { role: 'alert' } : {}) }, icon('warn'), h('span', {}, text)), inTheWay = (one, to, kind) => [warned(reason(one.why === 'router_taken' ? { ...one, outside: to?.outside } : one), kind), to && HANDS.includes(one.why) && h('p', { class: 'help' }, byHand(to))];
/** What a computer asks when the app speaks to the router, or what it wants to be told before anybody gets in. */
const LETS = { darwin: () => `Your Mac may ask whether ${self} may find devices on your network. Allow that: otherwise the app does not reach the router.`, linux: ({ https, http }) => `If this computer has a firewall, let port ${https}${http === null ? '' : ` and port ${http}`} through.` };
/** All that one press does for a name, and what stands in the way of it. */
const planned = ({ by, url, warns, to, caddy: its, system, opens, asks }, close) => h('div', { class: 'form' }, warns.flatMap((one) => inTheWay(one, to)),
  by === 'recued' && opens && warned('Reception, the part of Recued that people on the internet may see, is closed. It is opened with this, and whatever you have switched on there is open too.'),
  h('p', {}, 'This is what happens when you press the button:'),
  steps(...(by === 'recued' ? [`Customers open ${url}. The name still opens Recued. Recued has the certificate for it already, and keeps it new.`, asks ? 'Recued asks your router to let customers in: “Open this port for me” is turned on there.' : 'Recued has your router let customers in, as it does already.']
    : [[its.here ? `It starts Caddy ${its.version}, which is on this computer already. ` : `It fetches Caddy ${its.version} from its makers, at GitHub (${Math.round(its.size / 1e6)} MB), and starts it once it is sure that nobody changed it. `, 'It takes your customers in over https, so that nobody on the way can read what passes. Caddy is a program of The Caddy Authors, under the ', away(`https://github.com/caddyserver/caddy/blob/v${its.version}/LICENSE`, 'Apache License 2.0'), '. It runs only while the app does.'],
      'It asks your router to lead customers here, for an hour at a time and only while the app runs.', ['It gets a certificate for the name from Let’s Encrypt, whose ', away('https://letsencrypt.org/repository/', 'terms'), ' you accept with that. The name is then in a public list, as with every certificate.']]), by === 'recued' ? 'The staff’s door stays inside the shop. If a step fails, the app takes its changes back.' : 'Only the page for your customers is opened. Everything else in the app stays inside the shop. If a step does not work, all of it is taken back.'),
  by === 'caddy' && h('p', { class: 'help' }, `${LETS[system]?.(to) ?? ''} Caddy and Recued cannot share a port. To have both pages on port 443, add the name in Recued under Settings → Server → Hostnames and choose it here.`.trim()),
  h('div', { class: 'row end' }, button('Cancel', () => close(false)), button(warns.length > 0 ? 'Go on all the same' : 'Put it on the internet', () => close(true), { kind: 'main' })));
const NAMING = { recued: 'Opening a path to your customers’ page in Reception', bring: 'Fetching Caddy', router: 'Asking the router to let customers in', start: 'Starting Caddy', certificate: 'Getting the certificate', look: 'Opening the page once' };
/** The one way on which customers come straight here. One press does all of it, once the page has said what that is. */
const NAMED = 'named', byName = (tell) => {
  const box = h('div', { class: 'form', 'aria-live': 'polite' }), typed = h('input', { type: 'text', inputmode: 'url', placeholder: 'offers.example.com', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' }); let names = [], drawn;
  const plan = (el, name) => working(el, async () => {
    const got = await asked('/name', { name }); if (!got.ok) { refuse(got); return; } if (await sheet(`Your page at ${got.plan.name}`, (close) => planned(got.plan, close)) !== true) return;
    const on = await asked('/name/on', { name: got.plan.name }); if (on.ok) await through(); else refuse(on);
  });
  /** It works in the background, and goes on when this page is closed. */
  const through = async () => { for (;;) { const got = await ask('/name?by_itself'); if (!got.ok) { refuse(got); return; } if (got.work?.done && !got.work.running) { stays = NAMED; await load(); note(`Your customers’ page is at ${got.on?.url}`, 'success'); return; } draw(got); if (!got.work?.running) return; await wait(500); } };
  const leavesOpen = 'The app opened Reception to the internet. Turning off this path leaves Reception as it is.';
  const turnOff = (on) => {
    const off = button('Turn it off', () => void working(off, async () => {
      if (await sheet('Turn this address off?', (close) => [h('p', {}, on.by === 'recued' ? 'This takes out the path if it still leads to this app. Links to it will stop working.' : 'The links your customers have stop working.'), on.opened && h('p', {}, leavesOpen), h('div', { class: 'row end' }, button('Cancel', () => close(false)), button('Turn it off', () => close(true), { kind: 'main' }))]) !== true) return;
      const got = await asked('/name/off', {}); if (!got.ok) { refuse(got); return; } stays = NAMED; await load(); note('Turned off', 'success');
    })); return off;
  };
  const isOn = (on, work) => { const again = button('Try again', () => void plan(again, on.name), { kind: 'main' }), use = button('Use this address', () => does(use, '/address', { door: 'customer', url: on.url, sure: true }, () => load()), { kind: 'main' });
    return [h('p', {}, `It is on, at ${on.url}. ${on.by === 'recued' ? 'Recued opens it, and keeps its certificate new.' : 'Caddy opens it, for as long as the app runs, and keeps its certificate new.'}`), ...(on.trouble ? inTheWay(on.trouble, on.to) : work?.router ? inTheWay(work.router, work.to) : []),
      on.opened && h('p', { class: 'help' }, leavesOpen),
      !on.trouble && work?.done && h('p', { class: 'help' }, work.answers ? 'This computer opened it by its name.' : on.by === 'caddy' ? 'Let’s Encrypt came in by this name from the internet, so your customers do, too.' : 'This computer cannot tell whether it opens from outside. Try it once on a phone with its Wi-Fi off.'), h('div', { class: 'row' }, on.trouble && again, on.url !== state.customer_url && use, turnOff(on))]; };
  const start = () => { const go = button('See what it takes', () => void plan(go, typed.value), { kind: names.length > 0 ? 'plain' : 'main' }); typed.onkeydown = (event) => { if (event.key === 'Enter') go.click(); };
    return [h('p', {}, 'Customers come straight to this computer, and nobody on the way can read what passes. Your router has to let them in. Some internet providers give a shop no address of its own: then this way does not work.'), names.length > 0 && h('p', {}, `Your Recued has ${names.length === 1 ? 'a name' : 'names'} already:`), names.length > 0 && h('div', { class: 'row' }, names.map((one) => { const el = button(`Use ${one}`, () => void plan(el, one), { kind: 'main' }); return el; })),
      field('customers-name', names.length > 0 ? 'Or another name' : 'The name your customers are to open', typed, `One of your own, that leads to the internet address of your shop.${names.length > 0 ? '' : ' A name from Recued Pro follows that address by itself: with it, there is nothing for you to look after.'}`), h('div', { class: 'row' }, go)]; };
  const draw = ({ on, work }) => {
    // It is asked every half second, and says something new less often.
    const now = JSON.stringify([on, work]); if (now === drawn) return; drawn = now; tell(on); const at = work?.steps.indexOf(work.at), { failed } = work ?? {};
    box.replaceChildren(...(work?.running ? [h('ol', { class: 'steps' }, work.steps.map((step, i) => h('li', { class: i < at ? 'done' : i === at ? 'now' : '' }, icon(i < at ? 'check' : 'waiting'), step === 'bring' && i === at && work.part > 0 ? `${NAMING[step]}: ${Math.floor(work.part * 100)} %` : NAMING[step])))]
      : [...(failed ? [...inTheWay(failed, work.to, 'danger'), ...(failed.why === 'not_let_in' && work.router ? inTheWay(work.router, work.to) : []), failed.why !== 'check_reception' && h('p', { class: 'help' }, on ? 'It goes on as it was before.' : work.by === 'recued' ? 'The app left your settings as they were.' : 'All of it was taken back, so nothing is open.')] : []), ...(on ? isOn(on, work) : start())]).filter(Boolean));
  };
  return async () => { const got = await ask('/name'); if (!got.ok) { refuse(got); return null; } names = got.names ?? []; if (got.work?.running) void through(); else draw(got); return box; };
};
const customerWays = (port) => h('div', { class: 'form' }, h('h3', {}, 'Ways to get an address'), state.named && nameFold(),
  fold('With Tailscale', 'You need no name of your own, and change nothing in your router.', byTailscale()),
  fold('With Cloudflare', 'For a name of your own. You change nothing in your router.', () => [h('p', {}, 'Your name has to be managed at Cloudflare. What passes goes through their computers, where they could read it.'),
    steps(['In ', away('https://dash.cloudflare.com', 'Cloudflare’s dashboard'), ', under Networking → Tunnels, create a tunnel. It shows a command: run that on this computer.'],
      ['In that tunnel, add a route of the kind “Published application”. Choose the name customers are to open, and give it this Service URL:', h('pre', { class: 'command' }, `http://127.0.0.1:${port}`)], 'Write the name in the field above, with https:// before it, and save.')]));
/** What was just done has its place open, and so has what does not work. */
const opened = (is, el) => { if (is) el.open = true; return el; };
const nameFold = () => { const { on, work } = state.named, says = (now) => (now ? (now.trouble ? `At ${now.url}. Something is in the way` : `On, at ${now.url}`) : 'One from Recued, or one of your own. The app does the rest.'), el = fold('With a name', says(on), byName((now) => { el.querySelector('summary .help').textContent = says(now); })); const is = stays === NAMED || on?.trouble || work?.running; if (stays === NAMED) stays = null; return opened(is, el); };

/** Where anybody can book. Until it has an address it can be looked at here, on the app's own computer. */
const bookingPage = ({ url, svg }, port) => {
  const here = ['localhost', '127.0.0.1'].includes(location.hostname), code = svg && `data:image/svg+xml,${encodeURIComponent(svg)}`;
  if (!url) return here && h('div', { class: 'row' }, h('a', { class: 'button plain', target: '_blank', rel: 'noopener', href: `http://127.0.0.1:${port}/` }, 'Look at your booking page here'));
  return h('div', { class: 'share' }, h('p', {}, 'This is your booking page. Put its address on your website, on your place in Google Maps and on your invoices, and hang the code up where people see it.'), h('p', { class: 'link' }, url),
    h('div', { class: 'row' }, button('Copy', async () => { if (await copyText(url)) note('Copied', 'success'); else getSelection().selectAllChildren(document.querySelector('.share .link')); }), h('a', { class: 'button plain', download: 'booking-page.svg', href: code }, 'Save the code to print')), h('img', { class: 'qr', alt: 'The code that opens your booking page', src: code }));
};

const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
/** The app's door opens anew under this page. Gives back why it could not, or nothing. */
const reopened = async () => { for (let i = 0; i < 60; i += 1) { await wait(500); const next = await ask('?by_itself'); if (next.ok && !next.moving?.now) return next.moving; if (next.why === 'closed') return next; } return { why: 'offline' }; };
/** The router gave this computer another address. */
const movedAway = () => {
  // Installed while it was on no network, it had none for phones to know.
  const before = new URL(state.staff_url).hostname, first = before === '127.0.0.1';
  const use = button(first ? 'Let phones in' : 'Use the new address', () => does(use, '/moved', {}, async ({ restarts }) => { if (!restarts || await reopened() === undefined) note('Now make everyone a new code', 'success'); await load(); }), { kind: 'main' });
  return h('section', { class: 'part device' }, h('h2', {}, first ? 'Let phones use this network' : 'This computer has another address now'), h('p', {}, first ? `Phones can reach the app at ${state.moved} after you allow access. Traffic is unencrypted. Only use a trusted staff network.` : `The shop’s phones look for it at ${before}, and it is at ${state.moved}.`), state.moving?.why && h('p', { class: 'banner danger', role: 'alert' }, icon('warn'), h('span', {}, `${reason(state.moving)} ${state.moving.stuck ? `It could not go back to how it was either. ${state.said ? 'Start' : mac ? 'Quit it, and start' : 'Close its window, and start'} it again with “${commands.start}”.` : 'All is as it was.'}`)), h('p', { class: 'help' }, `${first ? 'Let' : 'If this keeps happening, let'} your router always give this computer the same address. Then ${first ? 'phones always find it' : 'set it here once more, and it stays'}.`), h('div', { class: 'row' }, use));
};
/** Why the app itself gets nothing from Recued. It goes on trying, and so does this page. */
const GOES = {
  starting: 'The app is still asking Recued for what its screens show.', no_layout: 'Recued answers, but the app does not have what its screens look like yet. It tries again every half minute.',
  silent: 'Recued does not answer the app, so its screens show nothing new. Is it running? The app tries again by itself.', paused: 'Recued is paused. Nothing works in the app until you start it again there.',
  refused: (kit) => `Recued refuses what the screens ask for. Look there, under Contracts, whether every recipe of “${kit.name}: screens” is on. ${state.said ? `The file ${state.said}` : 'The app’s window'} may say more.`,
  board_key_off: (kit) => `“${kit.name}: screens” was revoked in Recued, so the app can show nothing.`,
  stopped: () => `The app itself is not running. ${saysWhat()}`,
};

/** Whether this computer starts the app when somebody signs in. */
const startForm = () => {
  const { on, came, asks } = state.by_itself, says = state.said ? ` What it has to say is in ${state.said}.` : '';
  const turn = (to, label, kind) => { const press = button(label, () => does(press, '/by-itself', { on: to }, async () => { stays = START; await load(); if (!to || state.by_itself.came) note(to ? 'Turned on' : 'Turned off', 'success'); }), { kind }); return press; };
  return h('div', { class: 'form' },
    on && !came && h('p', { class: 'banner warning' }, icon('warn'), h('span', {}, `The app is to start by itself, but it did not when this was tried.${asks.length > 0 ? ' Look in System Settings, under General → Login Items & Extensions, whether ' + (mac ? '“Recued Workshop”' : '“Node.js Foundation” or “node”') + ' may run in the background, and whether your Mac still asks something.' : ''} Then try again.`)),
    h('p', {}, on ? `The app starts as soon as you sign in to this computer, also after the computer was off, and needs no window. ${mac ? `“${commands.stop}”, in the menu of “${commands.start}”, ends it. Opening “${commands.start}”` : `In its folder, “${commands.stop}” ends it, and “${commands.start}”`} starts it again, also after an update.${says}`
      : state.said ? `The app still runs, until “${commands.stop}” or until this computer is turned off. After that it runs as long as ${mac ? '' : 'a window with '}“${commands.start}” is open.${says}` : `The app runs as long as ${mac ? `“${commands.start}”` : 'its window'} is open. After the computer was off, somebody has to ${mac ? 'open it again' : `start it again with “${commands.start}”`}.`),
    asks.length > 0 && h('p', { class: 'help' }, asks.map((one) => ASKS[one]).join(' ')),
    h('div', { class: 'row' }, on && !came && turn(true, 'Try again', 'main'), turn(!on, on ? 'Turn it off' : 'Turn it on', on ? 'plain' : 'main')));
};
/** What is not as the person was told has its place open, and so has what they changed just now. */
const START = 'by_itself', startFold = (fresh) => {
  const { on, came } = state.by_itself, el = fold('Starts by itself', !on ? 'Off' : came ? 'On: whenever you sign in to this computer' : 'It did not start when this was tried', () => startForm());
  if (stays === START || (on ? !came : fresh)) { stays = null; el.open = true; } return el;
};
/** Once it runs: the last code, and everything that can be made one's own, each opened only when it is wanted. */
const manage = () => {
  if (state.kit === undefined) { show(h('h1', {}, 'The app’s setup'), h('p', { class: 'lead' }, 'The settings of this app name no industry it knows, so there is nothing to change here.'), ownKeyFold()); return; }
  const { kit, look, device: one, asks, extras, book, staff_url, customer_url, ports, named } = state, fresh = state.work?.done === true;
  /** What has to be filled in before some work can start is open right after the install, and in the list with the rest later. */
  const askFolds = (wanted) => asks.flatMap(({ name, why, before, several, extra }, i) => {
    if (extra !== undefined || wanted(before) !== true) return [];
    const el = fold(name, why, (close) => (several ? listOf(i) : formOf(i, state.guide?.mailbox === i ? load : close)));
    if (fresh && before) el.open = true;
    return [el];
  });
  const reveal = (label) => {
    const target = [...page.querySelectorAll('details.fold')].find((one) => one.querySelector('summary strong').textContent === label);
    if (target) { target.open = true; target.querySelector('summary').focus({ preventScroll: true }); target.scrollIntoView({ block: 'start' }); }
    return target;
  };
  const title = h('h1', {}), status = h('div', { class: 'slot', 'aria-live': 'polite' });
  const moved = state.moved && (nearby(staff_url) || state.moving?.why ? movedAway() : fold('Connect staff phones', 'The app is available only on this computer.', movedAway));
  const back = button('Back to setup assistant', () => {
    back.remove();
    assistant.box.focus({ preventScroll: true });
    assistant.box.scrollIntoView({ block: 'start' });
  }, { kind: 'quiet', icon: 'back' });
  const assistant = setupAssistant({ state, ask, asked, reason, refuse, load,
    onStatus: (goes) => tell(goes),
    reveal: (label) => reveal(label)?.after(back),
    inspect: () => (guided || album)?.inspect(),
    imports: () => guided,
    visit: (where) => {
      const target = { plan: guided?.plan || album?.section, status: title, left, moved }[where];
      if (target) {
        if (where === 'moved' && target.tagName === 'DETAILS') target.open = true;
        if (where === 'plan' || where === 'moved') target.after(back);
        target.tabIndex = -1; target.focus({ preventScroll: true }); target.scrollIntoView({ block: 'start' });
      }
    },
  });
  const guided = kit.intro && onboarding({ state, asked, reason, refuse, does, reveal, report: assistant.report, reload: async (where) => {
    await load();
    if (where === 'Staff') reveal('Staff');
    else page.querySelector(where === 'device' ? '.code' : '#business-setup')?.scrollIntoView({ block: 'start' });
  } });
  const album = state.guide && albumSetup({
    state, ask, asked, refuse, load, report: assistant.report, back, people: () => reveal('People and screens'), phone: () => reveal(state.remote?.url ? 'Remote staff access' : 'A safe address for the shop’s phones'),
    mailbox: () => reveal(asks[state.guide.mailbox].name), permission: (recipe) => reveal(extras.find((extra) => extra.recipe === recipe).name),
    address: () => { if (named && !customer_url) stays = NAMED; reveal('A page for your customers'); },
  });
  const firsts = fresh ? askFolds((before) => before !== undefined) : [], guide = album?.section;
  const tell = (goes) => {
    assistant.connection(goes);
    const why = GOES[goes], anew = goes === 'board_key_off' && button('Make a new key for the screens', () => does(anew, '/screens', {}, () => load()), { kind: 'main' });
    title.textContent = guide ? `Set up ${kit.name}` : !fresh ? 'The app’s setup' : why === undefined ? `${kit.name} is ready` : `${kit.name} is installed`;
    status.replaceChildren(...(why === undefined ? [] : [h('p', { class: 'banner warning' }, icon('warn'), h('span', {}, typeof why === 'function' ? why(kit) : why)), ...(anew ? [h('div', { class: 'row' }, anew)] : [])]));
  };
  tell(state.goes);
  show(fresh && setupSteps(4), title, h('p', { class: 'lead' }, look.name && look.name.toLowerCase() !== kit.name.toLowerCase() ? `${look.name}, with ${kit.name}` : guide ? 'Check guests in, review their photos and share private galleries.' : kit.for),
    fresh && state.by_itself?.came && h('p', { class: 'help' }, 'It runs by itself from now on, also after the computer was off. You can close the window you started it in.'),
    state.apps && h('div', { class: 'row' }, button('Workshop Manager', showManager, { icon: 'back' }),
      workshopApps({ ask, reason, refuse }), h('span', { class: 'help' }, kit.name + ' · App settings')),
    status, leftOn(), one && device(one),
    assistant.box, moved,
    guide,
    firsts.length > 0 && part(`Before ${asks.find(({ before }) => before).before}`, ...firsts),
    guided && guided.plan,
    part(guide ? 'All settings' : 'Make it yours', !guide && h('p', { class: 'help' }, `Nothing here is needed to start. Come back with “${commands.setup}” whenever you like.`),
      maintenance(assistant.care),
      guided && fold('Staff', 'Add employees, review access and record departures or returns.', guided.staff),
      fold('People and screens', state.people.map((person) => person.name).join(', '), () => people()),
      state.backgroundImport && fold('Background imports', state.backgroundImport.on ? 'On' : 'Off', () => {
        const { on, recipes } = state.backgroundImport;
        const change = button(on ? 'Disable background imports' : 'Allow background imports',
          () => does(change, '/automation', { on: !on, importing: true }, () => load()), { kind: 'main' });
        return [h('p', {}, 'Give Workshop its own access to import from the attached folder while staff phones are closed. An organiser chooses the event and starts the watch in People.'),
          h('p', { class: 'help' }, 'For local matching, enable Scan for faces before granting this access. You can turn access off and back on to update it. Review and delivery stay manual.'),
          h('p', { class: 'help' }, recipes.join(' · ')), change];
      }),
      state.automation && fold('Automation access', state.automation.paused ? 'Checks paused in Workshop Manager' : state.automation.on ? 'On' : 'Off', () => {
        const { on, recipes } = state.automation;
        const change = button(on ? 'Turn off and pause all rules' : 'Allow automations', () => does(change, '/automation', { on: !on }, () => load()), { kind: 'main' });
        return [h('p', {}, state.automation.alerts ? 'Allow Workshop to check the live list for internal staff alerts, even when nobody is signed in. Set up each rule in Shift desk → Automations.' : 'Allow Workshop to read the register, create work and add internal notes with its own Recued key. Managers choose which rules to run under More → Automations.'),
          h('p', { class: 'help' }, recipes.join(' · ')),
          h('p', { class: 'help' }, on ? 'Turning this off stops new checks. Managers will need to enable each rule again. Work already sent to Recued stays there.' :
            'You can practice without access. For live rules, leave Workshop and Recued running on this computer.'), change];
      }),
      state.remote && remoteFold(state.remote),
      askFolds((before) => !fresh || before === undefined),
      extras.map((extra) => { const el = fold(extra.name, extra.half ? 'Not finished' : extra.on ? 'On' : 'Off', () => extraForm(extra)); if (extra.recipe === stays) { stays = null; el.open = true; } return el; }),
      fold('Name, colour and logo', 'What people see at the top of every page.', () => lookForm()),
      fold('Words, stages and lists', 'Advanced layout changes, drafts and previous versions. For everyday changes, open Business settings in Setup assistant.', () => layoutForm()),
      (kit.customers.length > 0 || kit.waiting) && opened(named?.work?.running || named?.on?.trouble || stays === NAMED, fold('A page for your customers', customer_url ? `At ${customer_url}${named?.on?.trouble && named.on.url === customer_url ? '. Something is in the way' : ''}` : kit.waiting ? 'Let people check their number with a private link.' : guide ? 'Set up guest check-in and private galleries.' : book ? 'They have none yet, so you book for them and write down their answers. With an address on the internet, they do both by themselves.' : 'They have none yet, so you write down their answers. With an address on the internet, they answer by themselves.', () => [book && bookingPage(book, ports.customer), addressForm('customer', customer_url, 'The address customers open', kit.waiting ? 'A private link shows the number and current wait. Staff pages stay separate.' : guide ? 'Guests use this address for check-in and private galleries. Staff pages stay separate.' : `${book ? 'Anybody can book there. ' : ''}Customers open a link from you, look at the pictures and answer line by line. The staff’s door stays inside. If the address includes a path, write that part too.`,
        customer_url ? 'Open it once on a phone with its Wi-Fi off: that is how your customers come. With a new address, the links you sent before still lead to the old one.' : 'You have none yet? Below are three ways to get one.'), customerWays(ports.customer)].filter(Boolean))),
      fold('A safe address for the shop’s phones', staff_url.startsWith('https:') ? `At ${staff_url}` : `Now ${staff_url}, which is not https. With https nobody can read along or pass for somebody else, and the camera opens inside the app.`, () => [addressForm('staff', staff_url, 'The address the shop’s phones open', 'Keep this door inside: only for the shop’s own network, or a private one such as Tailscale.', 'Phones know the old address, so make everyone a new code afterwards.'),
        h('p', { class: 'help' }, 'It needs a name of yours and a certificate. With Caddy on this computer, this does both:'), caddyText('staff', ports.staff),
        named?.on?.by === 'caddy' && h('p', { class: 'help' }, 'The app has a Caddy of its own now, for your customers’ page, and two of them cannot have the same ports. So let yours do both, with this as well, and turn the app’s off:'), named?.on?.by === 'caddy' && caddyText('customer', ports.customer),
        named?.on?.by === 'recued' && h('p', { class: 'help' }, 'Caddy and Recued cannot both take port 443 on this computer. For the staff’s door, use another port or another computer. Turning off the customers’ path leaves Reception as it is.')].filter(Boolean)),
      state.by_itself && startFold(fresh && state.work.setup?.start !== false)),
    closeSetup());
  if (state.apps && destination) {
    const view = destination;
    destination = null;
    if (view === 'dashboard' && state.dashboard) void assistant.dashboard();
    if (view === 'first-day') assistant.firstDay();
    if (view === 'help') assistant.help();
    if (view === 'team' && state.opening) void assistant.team();
    if (view === 'people') reveal('People and screens');
    if (view === 'health') reveal('Business health and backups');
    if (view === 'appearance') reveal('Name, colour and logo');
    if (view.startsWith('daily-')) {
      const ask = asks[Number(view.slice(6))];
      if (ask?.daily) reveal(ask.name);
    }
  }
  // While the app gets nothing, the page looks again, and changes only what says so. That does not keep the page open.
  void (async () => { for (let goes = state.goes; goes !== 'ok' && title.isConnected;) { await wait(3000); const next = title.isConnected ? await ask('?by_itself') : {}; if (next.ok && next.goes !== goes) { goes = next.goes; tell(goes); } if (next.why === 'closed') return; } })();
};

// The local owner screens have a common starting palette. An installed
// business keeps its own fonts, colours, spacing and corner choices.
const workshopLook = { accent: '#07685a', colors: { light: { text: '#17343e' }, dark: { accent: '#76dbc6' } } };
const inManager = () => location.pathname === '/manager';
let destination = new URLSearchParams(location.search).get('view');
function showManager() {
  // Keep the setup session in this tab. A staff tab always uses its own
  // sign-in and never receives the owner's token.
  history.replaceState(null, '', '/manager');
  document.title = 'Workshop Manager';
  wear(workshopLook, plain);
  state = null;
  root.replaceChildren(workshopManager({ ask, asked, reason, refuse, close: () => finishSetup(),
    setup: view => {
      destination = view;
      history.replaceState(null, '', '/setup');
      document.title = 'Setup';
      wear(look, say);
      show(h('h1', {}, 'Opening setup…'));
      void load();
    },
  }));
}
const load = async () => {
  if (inManager()) return showManager();
  const got = await ask(''); if (!got.ok) { if (got.why === 'closed') closed(state === null ? got : { ...got, said: WHY.closed }); else show(h('h1', {}, 'The app’s setup'), h('p', { class: 'lead' }, reason(got)), h('div', { class: 'row' }, button('Try again', () => void load(), { kind: 'main' }))); return; }
  state = got;
  wear(state.installed ? look : workshopLook, say);
  if (state.work?.running) return void watch();
  if (state.installed) { forgetGuide(); manage(); } else if (state.work?.failed) await watch(); else choose();
};

const { words = {}, look = {} } = await fetch('/api/look').then((reply) => reply.json()).catch(() => ({}));
const say = makeSay({ lang: words.lang ?? WORDS.lang, close: plain('close') }), fmt = makeFormat(say); wear(look, say); document.title = 'Setup';
const passIn = () => new URLSearchParams(location.hash.slice(1)).get('pass'), pass = passIn();
// The link pasted into a window that has this page open already.
addEventListener('hashchange', () => { if (passIn() !== null) location.reload(); });
if (pass !== null) {
  // It works once, so what a history keeps of it opens nothing.
  history.replaceState(null, '', location.pathname); show(h('h1', {}, 'One moment'));
  const got = await ask('/open', { pass }); if (got.ok) { forgetGuide(); keepToken(got.token); } else note(reason(got), 'danger');
}
await load();
