import { button, group, h } from '../ui.js';

function draw(canvas, ink) {
  const pen = canvas.getContext('2d');
  pen.clearRect(0, 0, canvas.width, canvas.height);
  pen.lineWidth = 3; pen.strokeStyle = '#132c43'; pen.lineJoin = pen.lineCap = 'round';
  for (const path of ink) {
    pen.beginPath();
    for (let i = 0; i < path.length; i += 2) pen.lineTo(path[i], path[i + 1]);
    pen.stroke();
  }
}
const canvasOf = () => h('canvas', { class: 'visit-ink', width: 600, height: 180, 'aria-label': 'Customer signature' });

export function signature(saved = [], changed = () => {}) {
  const ink = saved.map((path) => [...path]), canvas = canvasOf();
  let pointer, count = ink.reduce((n, path) => n + path.length / 2, 0), kept = 0;
  draw(canvas, ink);
  const point = (event) => {
    if (pointer !== event.pointerId || count >= 3500) return;
    const box = canvas.getBoundingClientRect();
    const x = Math.round((event.clientX - box.left) * 600 / box.width), y = Math.round((event.clientY - box.top) * 180 / box.height);
    if (x < 0 || y < 0 || x > 600 || y > 180) return;
    const stroke = ink.at(-1);
    if (stroke.at(-2) === x && stroke.at(-1) === y) return;
    stroke.push(x, y); count++;
    draw(canvas, ink);
    if (Date.now() - kept >= 80 && stroke.length >= 4) { kept = Date.now(); changed(); }
  };
  canvas.onpointerdown = (e) => {
    if (pointer != null || ink.length >= 120 || count >= 3500) return;
    canvas.setPointerCapture(e.pointerId); pointer = e.pointerId; ink.push([]); point(e);
  };
  canvas.onpointermove = point;
  canvas.onlostpointercapture = () => { pointer = null; changed(); };
  const reset = () => { pointer = null; count = ink.length = 0; draw(canvas, ink); };
  const clear = button('Clear signature', () => { reset(); changed(); }, { kind: 'quiet' });
  return { canvas, clear, reset, paths: () => ink.filter((path) => path.length >= 4).map((path) => [...path]) };
}

export function completionReport(report, format = (at) => new Date(at).toLocaleString()) {
  const image = canvasOf();
  if (report.ink.length) draw(image, report.ink);
  const print = button('Print or save PDF', () => {
    const page = view.cloneNode(true);
    page.querySelector('button').remove();
    if (report.ink.length) draw(page.querySelector('canvas'), report.ink);
    page.id = 'printed-visit';
    document.body.append(page);
    try { window.print(); } finally { page.remove(); }
  }, { kind: 'quiet', icon: 'paper' });
  const view = group('Completion report',
    h('div', { class: 'visit-summary' }, report.summary),
    h('p', { class: 'help' }, 'Completed ', format(report.completed), ' · ', report.minutes, ' min on site'),
    report.name && h('p', {}, h('strong', {}, 'Accepted by '), report.name),
    report.ink.length > 0 && image, print);
  view.classList.add('visit-report');
  return view;
}
