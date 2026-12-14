// "Make your first beat": a hands-on guide. Each step spotlights one control and waits for you
// to actually use it (the studio announces what you did with eq:* events on document), then
// ticks and moves on. The page stays usable underneath. Shown on a first visit; "?" replays it.

const STEPS = [
  { sel: '#play', on: 'play', title: 'Press play',
    text: 'Press Play (or the space bar) to hear the beat.',
    already: () => document.querySelector('#play')?.classList.contains('on'),
    alreadyText: "It's playing. The green line shows where the loop is." },
  { sel: '#orbit', on: 'step', count: 3, title: 'Change the beat',
    text: 'Each row is one sound, and the loop plays left to right. Tap 3 squares to add hits, or tap lit ones to take them away.' },
  { sel: '#orbit', on: 'step', count: 1, title: 'Change a note',
    text: 'Rows like Bass play notes. Tap a lit square on one, then play a key on the piano in the studio (or on your keyboard: A S D F…) to change its note.' },
  { sel: '#inspector .card-top', on: 'shape', title: 'Change the sound',
    enter: () => { const d = document.querySelector('#inspector details.sec-sound'); if (d && !d.open) d.open = true; },
    text: 'This is the equation studio. Drag a slider and listen. The math is the sound itself: its numbers move with the sliders, and you can drag them too.' },
  { sel: '#mathbar', alt: '#write-math', on: 'own', optional: true, title: 'Bring your own math',
    enter: () => { const tab = document.querySelector('#write-math'); if (tab?.getAttribute('aria-selected') !== 'true') tab?.click(); },
    text: 'Optional: type any formula (or tap a Try example), press Hear it to hear it alone, then Add to beat. It becomes a new row.',
    altText: 'Optional: tap New sound in the studio, type any formula (or tap an example), hear it, then press Add to beat.' },
  { sel: '#listen-btn', title: "That's your beat!",
    text: 'Tap Done · Listen to press it onto a record and watch it play. The menu at the top has more songs, and My beat is a blank one to make your own.' },
];
const STORAGE = 'eq-tour';

export function tourSeen() {
  try { return localStorage.getItem(STORAGE) === 'done'; } catch { return false; }
}

const visible = (el) => el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && !el.disabled;

export function startTour() {
  if (document.querySelector('.tour')) return;
  const root = document.createElement('div');
  root.className = 'tour tour--guide';
  root.innerHTML = `
    <div class="tour__hole"></div>
    <div class="tour__card" role="dialog" aria-labelledby="tour-title" aria-describedby="tour-text">
      <div class="tour__count"></div>
      <h2 class="tour__title" id="tour-title"></h2>
      <p class="tour__text" id="tour-text"></p>
      <p class="tour__todo" role="status"></p>
      <div class="tour__dots" aria-hidden="true"></div>
      <div class="tour__buttons">
        <button class="tour__skip" type="button">End guide</button>
        <span></span>
        <button class="tour__back" type="button">Back</button>
        <button class="tour__next" type="button">Next</button>
      </div>
    </div>`;
  document.body.append(root);
  const $ = (c) => root.querySelector(c);
  const hole = $('.tour__hole'), card = $('.tour__card'), todo = $('.tour__todo'), next = $('.tour__next');
  $('.tour__dots').append(...STEPS.map(() => document.createElement('i')));
  let i = 0, got = 0, done = false, timer = 0;

  const target = () => {
    const s = STEPS[i];
    const el = document.querySelector(s.sel);
    return visible(el) ? el : (s.alt && document.querySelector(s.alt)) || el;
  };
  const place = () => {
    const el = target();
    if (!visible(el)) { hole.style.width = '0'; return; }
    const r = el.getBoundingClientRect();
    const pad = 8;
    const x0 = Math.max(4, r.left - pad), x1 = Math.min(innerWidth - 4, r.right + pad);
    const y0 = Math.max(4, r.top - pad), y1 = Math.min(innerHeight - 4, r.bottom + pad);
    Object.assign(hole.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${Math.max(0, y1 - y0)}px` });
    // Beside the spotlight if it is big (the circle), else below it, else above, else at the bottom.
    const cw = card.offsetWidth, ch = card.offsetHeight, vw = innerWidth, vh = innerHeight, gap = 14;
    // Never cover the circle: a target inside it (the play button) puts the card beside the whole circle.
    const ring = el.closest('#orbit')?.getBoundingClientRect();
    const z = ring && ring.height > vh * 0.4 ? { top: ring.top, height: ring.height, x0: ring.left - pad, x1: ring.right + pad }
      : { top: r.top, height: r.height, x0, x1 };
    let left, top;
    if (z.height > vh * 0.4 && vw - z.x1 > cw + gap * 2) { left = z.x1 + gap; top = Math.max(12, Math.min(vh - ch - 12, z.top + 40)); }
    else if (z.height > vh * 0.4 && z.x0 > cw + gap * 2) { left = z.x0 - gap - cw; top = Math.max(12, Math.min(vh - ch - 12, z.top + 40)); }
    else {
      top = y1 + gap;
      if (top + ch > vh - 12) top = y0 - gap - ch;
      if (top < 12) top = vh - ch - 16;
      left = Math.min(vw - cw - 12, Math.max(12, r.left + r.width / 2 - cw / 2));
    }
    Object.assign(card.style, { left: `${left}px`, top: `${top}px` });
  };
  const paintTodo = () => {
    const s = STEPS[i];
    if (done) { todo.textContent = '✓ Nice!'; todo.className = 'tour__todo ok'; return; }
    todo.className = 'tour__todo';
    todo.textContent = !s.on ? '' : s.count > 1 ? `Your turn: ${got} of ${s.count}` : 'Your turn';
  };
  const show = (n) => {
    clearTimeout(timer);
    i = Math.max(0, Math.min(STEPS.length - 1, n));
    got = 0;
    const s = STEPS[i];
    s.enter?.();
    const usingAlt = !visible(document.querySelector(s.sel)) && s.alt;
    done = !s.on || !!s.already?.();
    $('.tour__count').textContent = `Make your first beat · ${i + 1} of ${STEPS.length}`;
    $('.tour__title').textContent = s.title;
    $('.tour__text').textContent = (s.already?.() && s.alreadyText) || (usingAlt && s.altText) || s.text;
    $('.tour__back').hidden = i === 0;
    next.textContent = i === STEPS.length - 1 ? 'Done' : done ? 'Next' : s.optional ? 'Skip' : 'Skip step';
    next.classList.toggle('quiet', !done && i < STEPS.length - 1);
    [...$('.tour__dots').children].forEach((d, k) => { d.classList.toggle('on', k === i); d.classList.toggle('past', k < i); });
    paintTodo();
    const el = target();
    if (visible(el)) {
      const r = el.getBoundingClientRect();
      if (r.top < 70 || r.bottom > innerHeight - 30) el.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    place();
    requestAnimationFrame(place); // after any layout the step's enter() caused
  };
  const onDid = (e) => {
    const s = STEPS[i];
    if (done || e.type !== `eq:${s.on}`) return;
    got += 1;
    if (got < (s.count ?? 1)) { paintTodo(); return; }
    done = true;
    paintTodo();
    next.textContent = 'Next';
    next.classList.remove('quiet');
    timer = setTimeout(() => show(i + 1), 1100);
  };
  const end = () => {
    clearTimeout(timer);
    try { localStorage.setItem(STORAGE, 'done'); } catch {}
    removeEventListener('resize', place);
    removeEventListener('scroll', place, true);
    document.removeEventListener('keydown', onKey, true);
    for (const s of STEPS) if (s.on) document.removeEventListener(`eq:${s.on}`, onDid);
    clearInterval(follow);
    root.classList.add('tour--out');
    setTimeout(() => root.remove(), 250);
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); end(); } };
  $('.tour__skip').addEventListener('click', end);
  $('.tour__back').addEventListener('click', () => show(i - 1));
  next.addEventListener('click', () => (i === STEPS.length - 1 ? end() : show(i + 1)));
  for (const s of STEPS) if (s.on) document.addEventListener(`eq:${s.on}`, onDid);
  addEventListener('resize', place);
  addEventListener('scroll', place, true);
  document.addEventListener('keydown', onKey, true);
  const follow = setInterval(place, 400);   // the card re-renders under the spotlight as you edit
  show(0);
}
