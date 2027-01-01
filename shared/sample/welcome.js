// Static artwork shared by the local welcome screen and the offline demo.
// All copy and controls live outside this decorative illustration.
const shape = (name, props) => {
  const tag = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(props)) tag.setAttribute(key, value);
  return tag;
};

export function businessIcon(id, icon) {
  if (id === 'auto-repair') {
    const mark = shape('svg', { class: 'icon icon-car', viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    mark.append(shape('path', { d: 'M4 11l2.5-6h11l2.5 6M3 11h18v7H3zM6 18v2m12-2v2M6 14.5h1.5m9 0H18' }));
    return mark;
  }
  const symbols = { 'customer-desk': 'contact', 'event-photos': 'camera', 'queue-desk': 'waiting', 'marketing-desk': 'trend' };
  return icon(symbols[id] ?? 'workshop');
}

export function storefront() {
  const art = shape('svg', { class: 'workshop-shop', viewBox: '0 0 330 192', 'aria-hidden': 'true' });
  const box = (x, y, width, height, fill, rx = 0) => shape('rect', { x, y, width, height, fill, rx });
  const path = (d, fill) => shape('path', { d, fill });
  const round = (cx, cy, r, fill) => shape('circle', { cx, cy, r, fill });
  const line = (d, stroke, width = 3) => shape('path', { d, stroke, fill: 'none',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-width': width });
  const pine = '#126559', navy = '#143f44', mint = '#70cfac', paper = '#fffcf4', gold = '#ffc465';
  art.append(round(172, 98, 91, '#bde6d7'), round(257, 43, 24, gold),
    path('M11 161q11-75 59-66t66 35q35-45 67-21 62-63 109 52z', '#9ad8bf'),
    line('M10 163h310m-249 10h188', '#80c7b3', 4),
    box(85, 69, 158, 92, paper), box(204, 69, 39, 92, '#f0a363'), box(85, 80, 158, 18, '#e9dfc5'),
    box(99, 103, 54, 41, navy, 2), box(103, 107, 46, 33, '#8fd8d2'),
    line('M117 107v33m17-33v33', navy), box(95, 142, 62, 6, pine, 2),
    box(164, 102, 31, 59, pine, 2), box(168, 106, 23, 32, '#bfebe0', 1), round(188, 143, 2, gold),
    box(214, 104, 19, 36, navy, 2), box(218, 108, 11, 28, '#9fd7ca'),
    path('M73 75l18-33h145l18 33z', pine), box(89, 37, 149, 9, navy, 4));
  for (let i = 0; i < 9; i++) {
    const x = 73 + i * 20, shade = i % 2 ? paper : mint;
    art.append(path('M' + x + ' 75L' + (91 + i * 16) + ' 46h16L' + (x + 20) + ' 75z', shade),
      path('M' + x + ' 75h20v4a10 10 0 0 1-20 0z', i % 2 ? '#f8edce' : pine));
  }
  art.append(round(57, 111, 21, pine), round(50, 92, 13, '#23957f'), line('M57 104v56m0-35 10-10', navy, 4),
    box(249, 133, 25, 28, '#e87852', 4), path('M260 134q-25-13-16-26 13 4 16 26q-3-35 11-38 8 9-11 38q10-27 24-23-1 18-24 23', pine),
    box(27, 28, 53, 36, paper, 10), path('M56 62h15v11z', paper),
    line('M42 46l8 7 14-15', pine, 4), line('M291 76v13m-6-7h12M83 15v9m-4-5h8', '#187b6d'));
  return art;
}

// A map of optional stages. Opening a screen never marks anything complete.
export function journey(h, current) {
  return h('ol', { class: 'workshop-journey', 'aria-label': 'Your path through Workshop' },
    ['Explore', 'Customize', 'Practise', 'Go live', 'Improve'].map(name =>
      h('li', { 'aria-current': current === name ? 'step' : undefined }, name)));
}
