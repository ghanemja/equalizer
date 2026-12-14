import {
  compile, EquationError, isParamName, noteToFreq, parsePattern, paramValues, renderSong, toWav, Player, VARIABLES, FUNCTIONS, CONSTANTS,
  triggers, songDuration, beatsPerBar,
} from './src/equalizer.js?v=dev';
import { INSTRUMENTS, SONGS, STARTER, byId, track as makeTrack } from './src/presets.js?v=dev';
import { initFeed } from './feed.js?v=dev';
import { startTour, tourSeen } from './tour.js?v=dev';
import { readMath } from './src/mathinput.js?v=dev';
import { RHYTHMS, RHYTHM_PRESETS, makeRhythm, toPattern } from './src/rhythms.js?v=dev';

const $ = (sel, el = document) => el.querySelector(sel);
const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else if (v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.filter((k) => k != null));
  return el;
};

const player = new Player();
/** Tell the first-beat guide what the visitor just did. */
const did = (what) => document.dispatchEvent(new CustomEvent(`eq:${what}`));
// computer keys that play the sound card's piano, from its lowest C up (see the keyboard handler)
const PIANO_KEYS = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k', 'o', 'l', 'p', ';'];
const KINDS = { drums: 'Drums', bass: 'Bass', keys: 'Keys & leads', pads: 'Pads', fx: 'FX' };
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** Step lengths a sound can use, as steps per beat, for the current grid. */
function rateOptions() {
  const { B, G } = meter();
  const opts = new Map([[G, 'One square']]);
  if (G % 2 === 0 && G > 2) opts.set(G / 2, 'Two squares');
  if (G > 1) opts.set(1, G === 2 ? 'One beat (two squares)' : 'One beat');
  opts.set(1 / B, B === 1 ? 'One bar (one beat)' : 'One bar');
  return opts;
}
let song;
let selected = 0;        // selected track index
let picked = null;       // { track, token } picked step in a note row
let rows = [];           // per track: its ring { el, label, steps, cellEls, track }
let stemIndex = [];      // song track index -> index in rendered stems
let plots = [];          // per track: its row's small plot { el, canvas, cache, track }
let selPlot = null;      // the editor's big plot of the selected sound
let triggerCache = null; // per track: when it fires in the loop

// --- Song state ---------------------------------------------------------------------

const num = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, +v)) : d);
const str = (v, max, d = '') => (typeof v === 'string' ? v.slice(0, max) : d);

/** Copy a song from an untrusted source (share link, storage) keeping only known, bounded fields. */
function sanitize(raw) {
  const s = { title: str(raw?.title, 60, 'Untitled'), bpm: num(raw?.bpm, 40, 220, 120), bars: [1, 2, 4, 8].includes(+raw?.bars) ? +raw.bars : 4, beatsPerBar: num(Math.round(+raw?.beatsPerBar), 1, 8, 4), stepsPerBeat: STEPS_PER_BEAT.includes(+raw?.stepsPerBeat) ? +raw.stepsPerBeat : 4, tracks: [] };
  for (let t of Array.isArray(raw?.tracks) ? raw.tracks.slice(0, 16) : []) {
    // The FM bell is gone: older songs that used it get the piano instead.
    if (t?.instrument === 'bell') {
      const { equation, params: p0 } = makeTrack('piano');
      t = { ...t, instrument: 'piano', equation, params: p0, ranges: {}, echo: Math.min(+t.echo || 0, 0.2),
        name: /^(bells?|keys)$/i.test(t.name ?? '') ? 'Piano' : t.name };
    }
    const params = {};
    for (const [k, v] of Object.entries(t?.params ?? {})) {
      if (isParamName(k) && Object.keys(params).length < 12) params[k] = num(typeof v === 'object' ? v?.value : v, -1e5, 1e5, 0);
    }
    const ranges = {};
    for (const [k, r] of Object.entries(t?.ranges ?? {})) {
      if (Object.hasOwn(params, k) && Array.isArray(r)) ranges[k] = [num(r[0], -1e5, 1e5, 0), num(r[1], -1e5, 1e5, 1)];
    }
    s.tracks.push({
      name: str(t?.name, 24, 'Sound'),
      instrument: Object.hasOwn(byId, t?.instrument) ? t.instrument : undefined,
      equation: str(t?.equation, 2000, '0'),
      params, ranges,
      pattern: str(t?.pattern, 800),
      rate: num(t?.rate, 0.125, 8, 4),
      note: noteToFreq(str(t?.note, 4)) ? t.note : undefined,
      gain: num(t?.gain, 0, 2.5, 0.7), pan: num(t?.pan, -1, 1, 0),
      lp: num(t?.lp, 0, 20000, 0), hp: num(t?.hp, 0, 20000, 0),
      echo: num(t?.echo, 0, 0.9, 0), echoTime: num(t?.echoTime, 0.0625, 4, 0.75),
      len: t?.len == null ? undefined : num(t.len, 0.005, 16, 1),
      gate: t?.gate ? str(t.gate, 300) : undefined,
      at: Array.isArray(t?.at) ? t.at.slice(0, 256).map((x) => num(x, 0, 600, 0)) : undefined,
      mute: !!t?.mute, solo: !!t?.solo,
    });
  }
  return s;
}

const kindOf = (t) => byId[t.instrument]?.kind ?? 'keys';
const soundName = (t) => byId[t.instrument]?.name ?? 'Custom equation';

function rangeOf(t, k) {
  const r = t.ranges?.[k] ?? (byId[t.instrument]?.params[k] && [byId[t.instrument].params[k].min, byId[t.instrument].params[k].max]);
  if (r) return r;
  const v = Math.abs(t.params[k]) || 1;
  return [0, Math.max(1, v * 2)];
}

/** The equation error for a track, or null if it can play. */
/**
 * Read an equation as written; if that doesn't compile, read it as everyday math (π, 2x, e^{...},
 * LaTeX, "y = ..."). Returns { equation, readAs, notes, error }: readAs is set when the math
 * reading was used, error when neither compiles (keeping the more useful message).
 */
function interpret(text, paramNames = []) {
  const err = (eq) => { try { compile(eq, paramNames); return null; } catch (e) { if (e instanceof EquationError) return e.message; throw e; } };
  const rawError = err(text);
  if (!rawError) return { equation: text, readAs: null, notes: [], error: null };
  const m = readMath(text, paramNames);
  const mathError = m.equation ? err(m.equation) : rawError;
  const unknown = (msg) => /^Unknown name "/.test(msg ?? '');
  if (!mathError || (unknown(mathError) && !unknown(rawError))) {
    return { equation: m.equation, readAs: m.equation !== text ? m.equation : null, notes: m.notes, error: mathError };
  }
  return { equation: text, readAs: null, notes: [], error: rawError };
}

function problem(t) {
  try {
    compile(t.equation, Object.keys(t.params));
    parsePattern(t.pattern);
    if (t.gate) compile(t.gate);
    return null;
  } catch (e) {
    if (e instanceof EquationError) return e.message;
    throw e;
  }
}

/** The song minus sounds whose equations don't compile, so a typo never stops the music. */
function playable() {
  stemIndex = [];
  const tracks = [];
  song.tracks.forEach((t, i) => { if (!problem(t)) { stemIndex[i] = tracks.length; tracks.push(t); } });
  return { ...song, tracks };
}

let renderTimer;
function changed({ now = false } = {}) {
  triggerCache = null;
  clearTimeout(renderTimer);
  const go = () => {
    try { localStorage.setItem('eq-song-v8', JSON.stringify(song)); } catch {}
    if (songPick.value === 'mine') try { localStorage.setItem(MINE_KEY, JSON.stringify(song)); } catch {}
    try { localStorage.setItem(LAST_KEY, JSON.stringify({ pick: songPick.value, song })); } catch {}
    if (player.playing) player.update(playable());
  };
  if (now) go(); else renderTimer = setTimeout(go, 140);
}

// --- Patterns -----------------------------------------------------------------------

const isNote = (tok) => tok !== '.' && tok !== '_' && tok !== '-' && tok.toLowerCase() !== 'x';
const isHit = (tok) => tok.toLowerCase() === 'x' || isNote(tok);
const isMelodic = (t) => !!(t.pattern ?? '').trim() && /\s/.test(t.pattern.trim());

function tokensOf(t) {
  const p = (t.pattern ?? '').trim();
  if (!p) return { compact: true, toks: Array(colsPerBar()).fill('.') };
  return /\s/.test(p) ? { compact: false, toks: p.split(/\s+/) } : { compact: true, toks: [...p.replace(/\|/g, '')] };
}
function setTokens(t, compact, toks) {
  t.pattern = toks.join(compact ? '' : ' ');
}
function transpose(tok, semis) {
  return tok.split('+').map((n) => {
    const f = noteToFreq(n);
    if (!f) return n;
    const midi = Math.round(69 + 12 * Math.log2(f / 440)) + semis;
    if (midi < 12 || midi > 120) return n;
    return NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
  }).join('+');
}
const noteLabel = (tok) => (isNote(tok) ? tok.split('+')[0] + (tok.includes('+') ? '+' : '') : '');

// --- Knobs --------------------------------------------------------------------------

const fmt = (v) => {
  const a = Math.abs(v);
  if (a >= 1000) return `${(v / 1000).toFixed(a >= 10000 ? 0 : 1)}k`;
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  if (a >= 1) return v.toFixed(2);
  return v.toFixed(3);
};

/**
 * A rotary knob. Drag up/down (shift for fine), scroll, or use arrow keys.
 * Double-click resets. scale: 'lin' | 'log' | 'off-log' (0 = off, then log).
 */
function knob({ label, min, max, value, scale = 'lin', reset = value, format = fmt, onInput, title }) {
  const el = h('div', { class: 'knob', tabindex: 0, role: 'slider', 'aria-label': label, title: title ?? `${label}: drag up/down, double-click to reset` });
  const val = h('div', { class: 'knob-value' });
  const wrap = h('div', { class: 'knob-wrap' }, el, val, h('div', { class: 'knob-label', text: label }));
  const logOk = min > 0 && max / min > 1;
  const toN = (v) => {
    if (scale === 'off-log') return v <= 0 ? 0 : 0.04 + 0.96 * Math.log(v / min) / Math.log(max / min);
    if (scale === 'log' && logOk) return Math.log(Math.max(v, min) / min) / Math.log(max / min);
    return (v - min) / (max - min || 1);
  };
  const fromN = (n) => {
    if (scale === 'off-log') return n < 0.04 ? 0 : min * (max / min) ** ((n - 0.04) / 0.96);
    if (scale === 'log' && logOk) return min * (max / min) ** n;
    return min + (max - min) * n;
  };
  let n = Math.min(1, Math.max(0, toN(value)));
  const show = (v) => {
    el.style.setProperty('--v', n.toFixed(4));
    val.textContent = format(v);
    el.setAttribute('aria-valuenow', String(+v.toPrecision(4)));
    el.setAttribute('aria-valuetext', format(v));
  };
  const set = (next) => {
    n = Math.min(1, Math.max(0, next));
    const v = +fromN(n).toPrecision(4);
    show(v);
    onInput(v);
  };
  show(value);
  let startY = 0, startN = 0;
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); startY = e.clientY; startN = n; el.focus(); });
  el.addEventListener('pointermove', (e) => { if (el.hasPointerCapture(e.pointerId)) set(startN + (startY - e.clientY) / (e.shiftKey ? 600 : 150)); });
  el.addEventListener('wheel', (e) => { e.preventDefault(); set(n - Math.sign(e.deltaY) * (e.shiftKey ? 0.005 : 0.03)); }, { passive: false });
  el.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 0.1 : 0.01;
    const map = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: 0.1, PageDown: -0.1 };
    if (e.key in map) { e.preventDefault(); set(n + map[e.key]); }
    if (e.key === 'Home') { e.preventDefault(); set(0); }
    if (e.key === 'End') { e.preventDefault(); set(1); }
  });
  el.addEventListener('dblclick', () => set(toN(reset)));
  return wrap;
}

// --- Waveform preview ---------------------------------------------------------------

function voiceSamples(t, count, seconds) {
  const fn = compile(t.equation, Object.keys(t.params));
  const pv = Object.values(paramValues(t.params));
  const first = tokensOf(t).toks.find(isNote);
  const f = (first && noteToFreq(first.split('+')[0])) || noteToFreq(t.note ?? 'A2');
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const tau = (i / count) * seconds;
    const v = fn(tau, tau, f, tau * song.bpm / 60, 0, 0, 0.5, song.bpm, ...pv);
    out[i] = Number.isFinite(v) ? Math.max(-1.2, Math.min(1.2, v)) : 0;
  }
  return out;
}

// --- The step grid ------------------------------------------------------------------

// The grid's shape: B beats per bar (time signature) and G squares per beat (3 = triplets).
const STEPS_PER_BEAT = [1, 2, 3, 4, 6, 8];
const meter = () => ({ B: song.beatsPerBar ?? 4, G: song.stepsPerBeat ?? 4 });
const colsPerBar = () => meter().B * meter().G;
const totalCols = () => song.bars * colsPerBar();

function instrumentSelect(t, onChange) {
  const sel = h('select', { 'aria-label': 'Sound' });
  if (t && !t.instrument) sel.add(new Option('Custom equation', ''));
  for (const [kind, label] of Object.entries(KINDS)) {
    const group = h('optgroup', { label });
    for (const inst of INSTRUMENTS.filter((i) => i.kind === kind)) group.append(new Option(inst.name, inst.id));
    sel.append(group);
  }
  sel.value = t?.instrument ?? '';
  sel.addEventListener('change', () => onChange(sel.value));
  return sel;
}

// --- The orbit: the loop as a circle -------------------------------------------------
// Each sound is a ring of steps. A bar runs clockwise from 12 o'clock through 270°, one bar
// at a time; the open quarter at the top left holds the sounds' names, beside their rings.

const SWEEP = 270;                              // degrees of the circle one bar uses
const O = { c: 500, outer: 466, hole: 182 };    // in viewBox units (0..1000); small orbits get a smaller hole
let viewBar = 0;                                // the bar the orbit shows
let follow = true;                              // turn the page as the playhead moves on
let playingBar = -1;
const SVGNS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
const polar = (r, deg) => { const a = (deg * Math.PI) / 180; return [O.c + r * Math.sin(a), O.c - r * Math.cos(a)]; };
function arcPath(r, a0, a1) {
  if (a1 - a0 < 0.01) a1 = a0 + 0.01;
  const [x0, y0] = polar(r, a0), [x1, y1] = polar(r, a1);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r.toFixed(1)} ${r.toFixed(1)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
}
const ringPitch = () => Math.min(56, (O.outer - O.hole - 16) / Math.max(1, song.tracks.length));
const ringRadius = (i) => O.outer - ringPitch() * (i + 0.5);

const svgIcon = (body) => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const SPEAKER = '<path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/>';
const ICONS = {
  sound: svgIcon(SPEAKER + '<path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>'),
  muted: svgIcon(SPEAKER + '<path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" opacity=".35"/><path d="M3 3l18 18" stroke-width="2.4"/>'),
};

/** Rebuild the grid: one row per sound (its name, then a bar of tap cells), then the bar switcher. */
function buildGrid() {
  const grid = $('#orbit');
  const lanes = $('#lanes');
  lanes.textContent = '';
  viewBar = Math.min(viewBar, song.bars - 1);
  const { B, G } = meter();
  const cols = colsPerBar();
  grid.style.setProperty('--cols', cols);
  grid.style.setProperty('--group', G);

  // the count along the top: 1 2 3 4, one number per beat
  const head = h('div', { class: 'lane head', 'aria-hidden': 'true' }, h('span', { class: 'lane-name' }));
  const nums = h('div', { class: 'cells' });
  for (let b = 0; b < B; b++) nums.append(h('span', { class: 'beat-num', style: `grid-column: ${b * G + 1} / span ${G}`, text: String(b + 1) }));
  head.append(nums, h('span', { class: 'spark-head', text: 'plot' }));
  lanes.append(head);

  rows = song.tracks.map((t, i) => {
    const kind = kindOf(t);
    const name = h('button', { class: 'nm', text: t.name, title: `${soundName(t)}: open it`, 'aria-label': `Open ${t.name}`,
      onclick: () => { select(i); if (!player.playing) hearSelected(); } });
    const mute = h('button', { class: 'mute' });
    const paintMute = () => {
      mute.classList.toggle('on', !!t.mute);
      mute.setAttribute('aria-pressed', String(!!t.mute));
      mute.setAttribute('aria-label', `${t.mute ? 'Unmute' : 'Mute'} ${t.name}`);
      mute.title = t.mute ? 'Muted: tap to unmute' : 'Tap to mute';
      mute.innerHTML = t.mute ? ICONS.muted : ICONS.sound;
    };
    paintMute();
    const label = h('div', { class: `ring-label lane-name${t.mute ? ' muted' : ''}`, 'data-kind': kind }, mute, name);
    const steps = h('div', { class: 'cells', role: 'group', 'aria-label': `${t.name} steps` });
    const spark = h('canvas', { class: 'lane-spark', 'aria-hidden': 'true', title: `${t.name}: its equation, lit up as it plays` });
    const el = h('div', { class: `lane${t.mute ? ' muted' : ''}`, 'data-kind': kind }, label, steps, spark);
    mute.addEventListener('click', () => {
      t.mute = !t.mute; paintMute();
      el.classList.toggle('muted', t.mute); label.classList.toggle('muted', t.mute);
      paintChannels();
      changed({ now: true });
    });
    lanes.append(el);
    const row = { el, label, steps, spark, track: t, index: i, paintMute };
    paintRing(row);
    return row;
  });

  if (song.tracks.length < 16) {
    lanes.append(h('div', { class: 'lane add' }, h('div', { class: 'ring-label add lane-name' },
      h('button', { class: 'add-btn', id: 'write-math', text: '+ Add sound', title: 'Write a new sound in the studio', onclick: () => { reveal('math'); newSound(); } }))));
  }
  // every row's plot: dim when quiet, lighting up along its curve each time it plays
  plots = rows.map((r) => ({ el: r.el, canvas: r.spark, cache: null, track: r.track, spark: true }));
  paintSilenced();
  paintBarnav();
  buildMixer();
  markSelected();
}

function paintSilenced() {
  const soloing = song.tracks.some((t) => t.solo);
  for (const r of rows) {
    r.el.classList.toggle('silenced', soloing && !r.track.solo);
    r.label.classList.toggle('silenced', soloing && !r.track.solo);
  }
}

/** Lay one bar of a sound's pattern along its row. Repeats of a shorter pattern are dimmed. */
function paintRing(row) {
  const t = row.track;
  row.steps.textContent = '';
  const { compact, toks } = tokensOf(t);
  const cpb = colsPerBar();
  const span = Math.max(1, Math.round(meter().G / (t.rate ?? 4)));
  const per = Math.max(1, Math.floor(cpb / span));
  const first = Math.floor((viewBar * cpb) / span);
  row.span = span;
  row.cellEls = [];
  for (let s = 0; s < per; s++) {
    const c = first + s;
    const k = c % toks.length;
    const tok = toks[k];
    const on = compact ? tok.toLowerCase() === 'x' : isHit(tok);
    const classes = ['step'];
    if (on) classes.push('on');
    if (c >= toks.length) classes.push('ghost');
    if ((s * span) % meter().G === 0) classes.push('down');
    if (picked && picked.track === t && picked.token === k && on) classes.push('picked');
    const label = !compact && on ? noteLabel(tok) : '';
    const cell = h('button', {
      class: classes.join(' '), type: 'button', style: span > 1 ? `grid-column: span ${span}` : '',
      'aria-pressed': String(on), 'aria-label': `${t.name}, bar ${viewBar + 1} step ${s + 1}${label ? `, ${tok}` : ''}`,
      title: on ? (label ? `${tok}: tap to edit, tap again to remove` : 'Tap to remove') : 'Tap to add',
    });
    if (label) cell.append(h('span', { class: 'note', text: label }));
    cell.addEventListener('click', () => clickCell(row, k));
    row.steps.append(cell);
    row.cellEls.push(cell);
  }
}
const drawCells = paintRing;

function clickCell(row, k) {
  did('step');
  reveal('card');
  const t = row.track;
  const cur = tokensOf(t);
  if (follow && player.playing) { follow = false; paintBarnav(); } // hold this bar still while editing it
  if (selected !== row.index) select(row.index);
  if (cur.compact) {
    cur.toks[k] = cur.toks[k].toLowerCase() === 'x' ? '.' : 'x';
    picked = null;
  } else if (isHit(cur.toks[k])) {
    // first click picks the note for editing, a second click removes it
    if (picked && picked.track === t && picked.token === k) { cur.toks[k] = '.'; picked = null; }
    else picked = { track: t, token: k };
  } else {
    cur.toks[k] = [...cur.toks.slice(0, k)].reverse().find(isNote) ?? cur.toks.find(isNote) ?? (kindOf(t) === 'bass' ? 'C2' : /chord/i.test(t.name) ? 'C4+E4+G4' : 'C4');
    picked = { track: t, token: k };
  }
  setTokens(t, cur.compact, cur.toks);
  paintRing(row);
  buildInspector();
  changed({ now: true });
  // Prototyping is listening: the first hit you add starts the loop.
  if (!player.playing && isHit(cur.toks[k])) play();
}

function select(i) {
  reveal('card');
  setStudio('sound');
  if (i === selected && $('#inspector').childElementCount) return;
  selected = i;
  if (picked && picked.track !== song.tracks[i]) picked = null;
  markSelected();
  buildInspector();
  showSelected();
}

/** The left panel shows either the equation you are writing or the selected sound's card. */
function studioMode() { return $('#studio').dataset.mode; }
function setStudio(mode) {
  const st = $('#studio');
  if (st.dataset.mode === mode) return;
  st.dataset.mode = mode;
  paintStudioHead();
  $('#write-math')?.classList.toggle('on', mode === 'write');
  if (mode === 'write') requestAnimationFrame(() => paintDraft());
}
function paintStudioHead() {
  const writing = $('#studio').dataset.mode === 'write';
  $('#studio-back').hidden = !writing || !song.tracks[selected];
}

function markSelected() {
  rows.forEach((r, i) => {
    r.el.classList.toggle('selected', i === selected);
    r.label.classList.toggle('selected', i === selected);
  });
  const t = song.tracks[selected];
  if (t) $('#back-name').textContent = t.name;
  if (!t && studioMode() === 'sound') setStudio('write');
  paintStudioHead();
  paintChannels();
}

/** Bar 1 2 3 4 under the orbit, and whether the page turns with the beat. */
function paintBarnav() {
  const nav = $('#barnav');
  nav.textContent = '';
  if (song.bars < 2) return;
  nav.append(h('span', { class: 'lbl', text: 'Bar' }));
  for (let b = 0; b < song.bars; b++) {
    nav.append(h('button', {
      class: `bar${b === viewBar ? ' on' : ''}${b === playingBar && player.playing ? ' live' : ''}`, text: String(b + 1),
      'aria-pressed': String(b === viewBar), 'aria-label': `Show bar ${b + 1}`,
      onclick: () => { follow = false; showBar(b); },
    }));
  }
  nav.append(h('button', {
    class: `follow${follow ? ' on' : ''}`, 'aria-pressed': String(follow), title: 'Turn the page as the beat moves on',
    text: follow ? 'Following the beat' : 'Follow the beat',
    onclick: () => { follow = !follow; if (follow && playingBar >= 0 && player.playing) showBar(playingBar); else paintBarnav(); },
  }));
}
function showBar(b) {
  viewBar = b;
  rows.forEach(paintRing);
  lastCol = -1;
  paintBarnav();
}

// --- The add-sound sheet: every preset with a picture of its wave, or your own --------

function openAdd() {
  const dlg = $('#add-dialog');
  const body = $('#add-body');
  body.textContent = '';
  if (song.tracks.length >= 16) { toast('16 sounds is the most a beat can have'); return; }
  const close = () => dlg.close();
  body.append(h('button', { class: 'tile own', onclick: () => { close(); newSound(); } },
    h('b', { text: '+ Write your own' }), h('small', { text: 'Any equation: textbook math, Desmos, LaTeX. Start from an example.' })));
  const sparks = [];
  for (const [kind, label] of Object.entries(KINDS)) {
    const list = INSTRUMENTS.filter((i) => i.kind === kind);
    if (!list.length) continue;
    body.append(h('h3', { text: label, 'data-kind': kind }));
    const grid = h('div', { class: 'tiles' });
    for (const inst of list) {
      const canvas = h('canvas', { 'aria-hidden': 'true' });
      const [short, desc] = inst.name.split(' · ');
      grid.append(h('button', { class: 'tile', 'data-kind': kind, title: inst.equation, onclick: () => {
        close();
        const t = makeTrack(inst.id);
        if (!t.pattern) t.pattern = 'x' + '.'.repeat(colsPerBar() - 1);
        t.rate = meter().G;
        song.tracks.push(t);
        selected = song.tracks.length - 1;
        picked = null;
        buildGrid(); buildInspector(); showSelected(); changed({ now: true });
        if (!player.playing) hearSelected();
        toast(`Added ${t.name}: tap its row to add hits`);
        did('own');
      } }, canvas, h('b', { text: short }), desc ? h('small', { text: desc }) : null));
      sparks.push([canvas, inst, kind]);
    }
    body.append(grid);
  }
  dlg.showModal();
  requestAnimationFrame(() => {
    for (const [canvas, inst, kind] of sparks) {
      try {
        const t = makeTrack(inst.id);
        const secs = PLOT_SECONDS[kind];
        const c = renderSpark(canvas, sampleCurve(t.equation, t.params, defaultFreq(t), secs, 360), secs, KIND_COLORS[kind]);
        const g = canvas.getContext('2d');
        g.drawImage(c.bg, 0, 0); g.drawImage(c.bright, 0, 0);
      } catch {}
    }
  });
}
$('#add-close').addEventListener('click', () => $('#add-dialog').close());
$('#add-dialog').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// --- Math monitor: every sound's equation, plotted and animated ---------------------

const PLOT_SECONDS = { drums: 0.5, fx: 0.5, bass: 0.5, keys: 0.5, pads: 2 };

function freqName(f) {
  const midi = Math.round(69 + 12 * Math.log2(f / 440));
  return NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}
function defaultFreq(t) {
  const first = tokensOf(t).toks.find(isNote);
  return (first && noteToFreq(first.split('+')[0])) || noteToFreq(t.note ?? 'A2');
}

// --- Math plots: graph paper, axes, ticks, labels, and the curve -------------------

const PLOT_PAD = { l: 30, r: 16, t: 14, b: 20 }; // CSS px around the plot area
const MATH_FONT = '"STIX Two Text", "Cambria Math", "Latin Modern Roman", "Times New Roman", serif';

/** Sample an equation over [0, secs) at one pitch. Returns null if it doesn't compile. */
function sampleCurve(equation, params, f, secs, n) {
  try {
    const fn = compile(equation, Object.keys(params));
    const pv = Object.values(paramValues(params));
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const tau = (i / n) * secs;
      const v = fn(tau, tau, f, tau * song.bpm / 60, 0, 0, 0.5, song.bpm, ...pv);
      out[i] = Number.isFinite(v) ? Math.max(-1.2, Math.min(1.2, v)) : 0;
    }
    return out;
  } catch { return null; }
}

const tickLabel = (v) => (v === 0 ? '0' : `${+v.toFixed(v < 0.1 ? 3 : 2)}`);

/**
 * Pre-render a plot: `bg` holds graph paper, axes, ticks, labels and the dim curve;
 * `bright` holds the full-strength curve, revealed up to the playhead each frame.
 */
function renderPlot(canvas, samples, secs, color) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), hgt = Math.max(1, Math.round(canvas.clientHeight * dpr));
  canvas.width = w; canvas.height = hgt;
  const x0 = PLOT_PAD.l * dpr, x1 = w - PLOT_PAD.r * dpr, yT = PLOT_PAD.t * dpr, yB = hgt - PLOT_PAD.b * dpr;
  const ym = (yT + yB) / 2, amp = ((yB - yT) / 2) * 0.86;
  const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = hgt; return c; };
  const bg = mk(), bright = mk();
  const g = bg.getContext('2d');

  // graph paper: minor grid every 8px, major every 5 minor; horizontal lines on y = 0, ±0.5, ±1
  const minor = 8 * dpr;
  g.lineWidth = 1;
  for (let x = x0, k = 0; x <= x1 + 0.5; x += minor, k++) {
    g.strokeStyle = k % 5 ? 'rgba(120,180,255,0.05)' : 'rgba(120,180,255,0.11)';
    g.beginPath(); g.moveTo(Math.round(x) + 0.5, yT); g.lineTo(Math.round(x) + 0.5, yB); g.stroke();
  }
  for (let k = -4; k <= 4; k++) {
    const y = Math.round(ym - (k / 4) * amp) + 0.5;
    g.strokeStyle = k % 2 ? 'rgba(120,180,255,0.05)' : 'rgba(120,180,255,0.11)';
    g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
  }

  // axes with arrowheads
  const ax = 'rgba(232,232,242,0.7)';
  g.strokeStyle = ax; g.fillStyle = ax; g.lineWidth = Math.max(1, dpr);
  g.beginPath(); g.moveTo(x0, Math.round(ym) + 0.5); g.lineTo(x1 + 6 * dpr, Math.round(ym) + 0.5); g.stroke();
  g.beginPath(); g.moveTo(Math.round(x0) + 0.5, yB + 2 * dpr); g.lineTo(Math.round(x0) + 0.5, yT - 6 * dpr); g.stroke();
  const arrow = (x, y, dx, dy) => {
    g.beginPath(); g.moveTo(x, y);
    g.lineTo(x - dx * 6 * dpr - dy * 3 * dpr, y - dy * 6 * dpr - dx * 3 * dpr);
    g.lineTo(x - dx * 6 * dpr + dy * 3 * dpr, y - dy * 6 * dpr + dx * 3 * dpr);
    g.closePath(); g.fill();
  };
  arrow(x1 + 9 * dpr, Math.round(ym) + 0.5, 1, 0);
  arrow(Math.round(x0) + 0.5, yT - 9 * dpr, 0, -1);

  // ticks and labels
  g.font = `500 ${9.5 * dpr}px Inter, system-ui, sans-serif`;
  g.fillStyle = 'rgba(200,200,215,0.75)';
  g.textBaseline = 'middle'; g.textAlign = 'right';
  for (const v of [1, 0, -1]) {
    const y = ym - v * amp;
    g.fillRect(x0 - 3 * dpr, Math.round(y), 3 * dpr, Math.max(1, dpr));
    g.fillText(v < 0 ? '−1' : String(v), x0 - 5 * dpr, y);
  }
  g.textBaseline = 'top'; g.textAlign = 'center';
  const ticks = [0, secs / 2, secs];
  ticks.forEach((v, k) => {
    const x = x0 + (v / secs) * (x1 - x0);
    g.fillRect(Math.round(x), Math.round(ym) - 2 * dpr, Math.max(1, dpr), 4 * dpr);
    g.textAlign = k === 0 ? 'left' : k === ticks.length - 1 ? 'right' : 'center';
    g.fillText(k === ticks.length - 1 ? `${tickLabel(v)} s` : tickLabel(v), x + (k === 0 ? 2 * dpr : 0), yB + 4 * dpr);
  });
  // axis names, set like math
  g.font = `italic ${13 * dpr}px ${MATH_FONT}`;
  g.fillStyle = 'rgba(232,232,242,0.9)';
  g.textAlign = 'right'; g.textBaseline = 'bottom';
  g.fillText('τ', x1 + 8 * dpr, ym - 4 * dpr);
  g.textAlign = 'left'; g.textBaseline = 'top';
  g.fillText('f(τ)', x0 + 6 * dpr, yT - 8 * dpr);

  const box = { x0, x1, ym, amp, hgt, dpr, color };
  drawEnvelope(g, samples, box, 0.45, false);
  drawEnvelope(bright.getContext('2d'), samples, box, 1, true);
  return { w, hgt, dpr, x0, x1, yT, yB, ym, amp, secs, samples, bg, bright, color };
}

/** The curve: a shaded envelope band plus its upper and lower edges. */
function drawEnvelope(ctx, samples, { x0, x1, ym, amp, hgt, dpr, color }, alpha, glow) {
  if (!samples) return;
  const cols = Math.max(1, Math.round(x1 - x0));
  const hi = new Float32Array(cols), lo = new Float32Array(cols);
  for (let c = 0; c < cols; c++) {
    const a = Math.floor((c / cols) * samples.length), b = Math.max(a + 1, Math.floor(((c + 1) / cols) * samples.length));
    let mn = Infinity, mx = -Infinity;
    for (let i = a; i < b; i++) { const v = samples[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
    hi[c] = ym - mx * amp; lo[c] = ym - mn * amp;
  }
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, 0, x1 - x0, hgt); ctx.clip();
  ctx.globalAlpha = alpha * 0.22; ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(x0, hi[0]);
  for (let c = 1; c < cols; c++) ctx.lineTo(x0 + c, hi[c]);
  for (let c = cols - 1; c >= 0; c--) ctx.lineTo(x0 + c, lo[c]);
  ctx.closePath(); ctx.fill();
  ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = 1.6 * dpr; ctx.lineJoin = 'round';
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = 8 * dpr; }
  for (const edge of [hi, lo]) {
    ctx.beginPath(); ctx.moveTo(x0, edge[0]);
    for (let c = 1; c < cols; c++) ctx.lineTo(x0 + c, edge[c]);
    ctx.stroke();
  }
  ctx.restore();
}

/** A row's small plot: just the curve and its zero line, no paper or labels. Same shape as renderPlot's result. */
function renderSpark(canvas, samples, secs, color) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), hgt = Math.max(1, Math.round(canvas.clientHeight * dpr));
  canvas.width = w; canvas.height = hgt;
  const x0 = 0, x1 = w, yT = 1, yB = hgt - 1, ym = hgt / 2, amp = (hgt / 2) * 0.82;
  const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = hgt; return c; };
  const bg = mk(), bright = mk();
  const g = bg.getContext('2d');
  g.fillStyle = 'rgba(120,180,255,0.12)';
  g.fillRect(0, Math.round(ym), w, Math.max(1, dpr));
  const box = { x0, x1, ym, amp, hgt, dpr, color };
  drawEnvelope(g, samples, box, 0.55, false);
  drawEnvelope(bright.getContext('2d'), samples, box, 1, true);
  return { w, hgt, dpr, x0, x1, yT, yB, ym, amp, secs, samples, bg, bright, color };
}

/** Draw a pre-rendered plot, revealing the curve up to time tau (or none if tau is null). */
function drawPlot(canvas, c, tau) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, c.w, c.hgt);
  g.drawImage(c.bg, 0, 0);
  if (tau == null || tau > c.secs) return;
  const x = c.x0 + Math.max(0, tau / c.secs) * (c.x1 - c.x0);
  g.drawImage(c.bright, 0, 0, Math.ceil(x), c.hgt, 0, 0, Math.ceil(x), c.hgt);
  g.save();
  g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = Math.max(1, c.dpr);
  g.setLineDash([3 * c.dpr, 3 * c.dpr]);
  g.beginPath(); g.moveTo(x, c.yT); g.lineTo(x, c.yB); g.stroke();
  g.restore();
  const v = c.samples ? c.samples[Math.min(c.samples.length - 1, Math.floor((tau / c.secs) * c.samples.length))] : 0;
  g.fillStyle = '#fff'; g.shadowColor = c.color; g.shadowBlur = 12 * c.dpr;
  g.beginPath(); g.arc(x, c.ym - v * c.amp, (c.hgt < 60 * c.dpr ? 2.2 : 3.5) * c.dpr, 0, Math.PI * 2); g.fill();
  g.shadowBlur = 0;
}

/** Equation as typeset-looking text: 2π for TAU, τ for tau, · for *, superscripts. Text nodes only. */
function prettyEq(equation, params = {}) {
  const frag = document.createDocumentFragment();
  const re = /(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)|([A-Za-z_]\w*)|(\^\s*(\d+(?:\.\d+)?))|(\*)|(\s+)|(.)/gi;
  const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '.': '·' };
  let m;
  while ((m = re.exec(equation))) {
    let text = m[0], cls = '';
    if (m[1]) cls = 'n';
    else if (m[2]) {
      const id = m[2];
      if (id === 'TAU') { text = '2π'; cls = 'c'; }
      else if (id === 'PI') { text = 'π'; cls = 'c'; }
      else if (id === 'tau') { text = 'τ'; cls = 'v'; }
      else if (Object.hasOwn(FUNCTIONS, id)) cls = 'fn';
      else if (Object.hasOwn(params, id)) cls = 'p';
      else cls = 'v';
    } else if (m[3]) { text = [...m[4]].map((ch) => SUP[ch] ?? ch).join(''); cls = 'sup'; }
    else if (m[5]) text = ' · ';
    else if (m[6]) text = ' ';
    frag.append(cls ? h('span', { class: cls, text }) : text);
  }
  return frag;
}

/** Curve for one sound at one pitch (cached until the equation, params, pitch or size change). */
function curveFor(p, t, f) {
  const key = `${t.equation}|${JSON.stringify(t.params)}|${f}|${p.canvas.clientWidth}x${p.canvas.clientHeight}|${song.bpm}`;
  if (p.cache?.key === key) return p.cache;
  const secs = PLOT_SECONDS[kindOf(t)];
  const samples = sampleCurve(t.equation, t.params, f, secs, Math.max(p.spark ? 200 : 400, p.canvas.clientWidth * (p.spark ? 4 : 8)));
  const color = getComputedStyle(p.el).getPropertyValue('--c').trim() || '#00e5ff';
  p.cache = { key, ...(p.spark ? renderSpark : renderPlot)(p.canvas, samples, secs, color) };
  return p.cache;
}

function computeTriggers() {
  const dur = songDuration(song);
  triggerCache = song.tracks.map((t) => {
    if (problem(t)) return [];
    try { return triggers(t, song, dur); } catch { return []; }
  });
}

/** The trigger sounding at loop position pos for track i, if any. */
function hitFor(i, pos) {
  if (pos == null) return null;
  let hit = null;
  for (const tr of triggerCache?.[i] ?? []) {
    if (tr.time > pos) break;
    if (pos < tr.end + 0.004) hit = tr;
  }
  return hit;
}

function paintPlot(p, t, hit, pos) {
  const f = hit ? hit.notes[0] : defaultFreq(t);
  const c = curveFor(p, t, f);
  const tau = hit ? pos - hit.time : null;
  drawPlot(p.canvas, c, tau);
  p.el.classList.toggle('hit', tau != null && tau < 0.09);
  return { f, c, tau };
}

// "Hear it" in the editor: one note of the selected sound, swept along its big plot.
let preview = null, previewCtx = null, previewSrc = null;

/** Every row's small plot, and the editor's big one, with the bright part following the sound. */
function updateMonitor(pos) {
  if (pos != null && !triggerCache) computeTriggers();
  plots.forEach((p, i) => {
    const t = song.tracks[i];
    if (t && p.track === t) paintPlot(p, t, hitFor(i, pos), pos);
  });
  const t = song.tracks[selected];
  if (!selPlot || !t || selPlot.track !== t) return;
  let hit = hitFor(selected, pos), at = pos;
  if (preview) {
    const tau = preview.ctx.currentTime - preview.start;
    if (tau > preview.len) preview = null;
    else { hit = { time: 0, notes: [preview.f] }; at = tau; }
  }
  const { f, c, tau } = paintPlot(selPlot, t, hit, at);
  const status = tau != null ? `τ = ${tau.toFixed(2)} s${isMelodic(t) || preview ? ` · ${freqName(f)} (${Math.round(f)} Hz)` : ''}` : `Plotted over ${c.secs} s at ${freqName(f)}`;
  if (selPlot.label.textContent !== status) selPlot.label.textContent = status;
}

// --- The sound card: the selected sound's equation, with its numbers to drag -----------

/**
 * A number you can drag: left/right (shift for fine), arrow keys, or double-click to reset.
 * Shows the value, with a name under it when it is a named parameter.
 */
function makeScrub({ value, min, max, reset = value, label, onSet }) {
  const log = min > 0 && max / min >= 20;
  const toN = (v) => (log ? Math.log(Math.max(v, min) / min) / Math.log(max / min) : (v - min) / (max - min || 1));
  const fromN = (n) => (log ? min * (max / min) ** n : min + (max - min) * n);
  let cur = value;
  const val = h('b');
  const el = h('span', { class: `scrub${label ? '' : ' lit'}`, tabindex: 0, role: 'slider', 'aria-label': label ?? `number ${value}`,
    'aria-valuemin': String(min), 'aria-valuemax': String(max), title: `${label ?? 'This number'}: drag left or right · double-click resets` },
    val, label ? h('small', { text: label }) : null);
  el.show = (v) => { cur = v; val.textContent = label ? fmt(v) : String(+(+v).toPrecision(4)); el.setAttribute('aria-valuenow', String(+(+v).toPrecision(4))); };
  el.show(value);
  const set = (n) => {
    const v = +fromN(Math.min(1, Math.max(0, n))).toPrecision(4);
    el.show(v);
    onSet(v);
    did('shape');
  };
  let startX = 0, startN = 0, moved = false;
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); startX = e.clientX; startN = toN(cur); moved = false; el.classList.add('dragging'); e.preventDefault(); el.focus({ preventScroll: true }); });
  el.addEventListener('pointermove', (e) => {
    if (!el.hasPointerCapture(e.pointerId)) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 2) moved = true;
    if (moved) set(startN + dx / (e.shiftKey ? 900 : 240));
  });
  const end = () => el.classList.remove('dragging');
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 0.1 : 0.01;
    const map = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: 0.1, PageDown: -0.1 };
    if (e.key in map) { e.preventDefault(); set(toN(cur) + map[e.key]); }
  });
  el.addEventListener('dblclick', () => set(toN(reset)));
  return el;
}

/** A parameter's name in words, for the sliders. Unknown names are shown as they are. */
const PARAM_WORDS = {
  bright: 'Brightness', decay: 'Length', hammer: 'Hammer', punch: 'Punch', base: 'Pitch', sweep: 'Drop speed',
  drive: 'Drive', tone: 'Tone', body: 'Body', gap: 'Spread', metal: 'Metal', sub: 'Sub', vib: 'Vibrato',
  width: 'Width', duty: 'Pulse width', wobble: 'Wobble', trem: 'Tremolo', spread: 'Detune', attack: 'Fade in',
  depth: 'Depth', rate: 'Speed', rise: 'Rise', index: 'Growl', ratio: 'Ratio', fall: 'Fall', sat: 'Grit', len: 'Length',
};
const friendlyName = (id) => PARAM_WORDS[id] ?? id.charAt(0).toUpperCase() + id.slice(1);

/**
 * The equation typeset as math, with every number in it draggable: a named parameter
 * changes its value; a plain number is rewritten in the equation itself.
 */
function equationView(t, { onParam, onEquation }) {
  const box = h('div', { class: 'eqn' }, h('span', { class: 'lhs' }, h('i', { text: 'f' }), '(', h('i', { text: 'τ' }), ')', ' = '));
  const chips = {};
  const parts = [];              // the equation's text, token by token, so a number can be rewritten in place
  const re = /(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)|([A-Za-z_]\w*)|(\^\s*(\d+(?:\.\d+)?))|(\*)|(\s+)|(-)|(.)/gi;
  const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '.': '·' };
  let m;
  while ((m = re.exec(t.equation))) {
    parts.push(m[0]);
    let text = m[0], cls = '';
    if (m[1]) {
      const at = parts.length - 1, v = +m[1];
      const span = v === 0 ? 1 : Math.abs(v);
      box.append(makeScrub({
        value: v, min: v < 0 ? -span * 3 : 0, max: Math.max(v === 0 ? 1 : 0, span * 3), reset: v,
        onSet: (nv) => { parts[at] = String(Math.abs(nv) < 1e-4 ? 0 : nv); onEquation(parts.join('')); },
      }));
      continue;
    }
    if (m[2]) {
      const id = m[2];
      if (Object.hasOwn(t.params, id)) {
        const [min, max] = rangeOf(t, id);
        const s = makeScrub({ value: t.params[id], min, max, reset: byId[t.instrument]?.params[id]?.value ?? t.params[id], label: id,
          onSet: (v) => { t.params[id] = v; for (const c of chips[id]) if (c !== s) c.show(v); onParam(); } });
        (chips[id] ??= []).push(s);
        box.append(s);
        continue;
      }
      if (id === 'TAU') { text = '2π'; cls = 'c'; }
      else if (id === 'PI') { text = 'π'; cls = 'c'; }
      else if (id === 'tau') { text = 'τ'; cls = 'v'; }
      else if (Object.hasOwn(FUNCTIONS, id)) cls = 'fn';
      else cls = 'v';
    } else if (m[3]) { text = [...m[4]].map((ch) => SUP[ch] ?? ch).join(''); cls = 'sup'; }
    else if (m[5]) text = '·';
    else if (m[6]) continue;
    else if (m[7]) text = '−';
    else if (/[+=<>?:]/.test(text)) text = ` ${text} `;
    box.append(cls ? h('span', { class: cls, text }) : text);
  }
  return box;
}

function buildInspector() {
  const box = $('#inspector');
  box.textContent = '';
  const t = song.tracks[selected];
  if (!t) {
    selPlot = null;
    box.append(h('div', { class: 'empty' }, h('h2', { text: 'No sounds yet' }),
      h('p', { text: 'Every sound here is an equation. Add one to start a beat.' }),
      h('button', { class: 'cta', text: '+ Add sound', onclick: openAdd })));
    return;
  }
  const kind = kindOf(t);
  box.dataset.kind = kind;
  const custom = !byId[t.instrument];

  // Head: name, which sound it started from, and what you can do with it
  const nameInput = h('input', { class: 'name', type: 'text', value: t.name, maxlength: 24, 'aria-label': 'Name of this sound' });
  nameInput.addEventListener('input', () => {
    t.name = nameInput.value;
    const r = rows[selected];
    if (r) r.label.querySelector('.nm').textContent = t.name;
    changed();
  });
  const soundPick = instrumentSelect(t, (id) => {
    const next = makeTrack(id);
    const sameKind = byId[id].kind === kindOf(t);
    Object.assign(next, { gain: t.gain, pan: t.pan, mute: t.mute, solo: t.solo });
    if (sameKind && t.pattern) Object.assign(next, { pattern: t.pattern, rate: t.rate });
    song.tracks[selected] = next;
    picked = null;
    buildGrid(); buildInspector(); showSelected(); changed({ now: true });
    if (!player.playing) hearSelected();
  });
  soundPick.setAttribute('aria-label', 'Change to another sound');
  const hear = h('button', { class: 'hear', title: 'Play one note of this sound', onclick: hearSelected });
  hear.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"/></svg>Hear it';
  const soloBtn = h('button', { class: `chip-btn${t.solo ? ' on' : ''}`, 'aria-pressed': String(!!t.solo), text: 'Solo', title: 'Hear only this sound' });
  soloBtn.addEventListener('click', () => {
    t.solo = !t.solo;
    soloBtn.classList.toggle('on', t.solo);
    soloBtn.setAttribute('aria-pressed', String(t.solo));
    paintSilenced();
    paintChannels();
    changed({ now: true });
  });

  // The equation: drag its numbers, or open it as text
  const eqHolder = h('div', { class: 'eqn-holder' });
  const paintEq = () => eqHolder.replaceChildren(equationView(t, {
    onParam: () => { for (const [id, show] of Object.entries(sliders)) show(t.params[id]); showSelected(); changed(); },
    onEquation: (text) => { t.equation = text; eq.value = text; validate(); showSelected(); changed(); },
  }));
  const eq = h('textarea', { class: 'eq', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', rows: 3, 'aria-label': 'Equation as text' });
  eq.value = t.equation;
  const err = h('div', { class: 'err', role: 'status' });
  const validate = () => {
    const msg = problem(t);
    eq.classList.toggle('bad', !!msg);
    err.classList.toggle('ok', !msg);
    err.textContent = msg ?? '✓ Plays';
    const unknown = msg && /^Unknown name "(\w+)"$/.exec(msg);
    if (unknown && isParamName(unknown[1])) {
      err.append(h('button', { text: `Make "${unknown[1]}" a number you can drag`, onclick: () => {
        t.params[unknown[1]] = 1;
        t.ranges = { ...t.ranges, [unknown[1]]: [0, 10] };
        buildInspector(); changed({ now: true });
      } }));
    }
  };
  const readAsLine = h('div', { class: 'read-as' });
  let eqTimer;
  eq.addEventListener('input', () => {
    const r = interpret(eq.value, Object.keys(t.params));
    t.equation = r.equation;
    readAsLine.replaceChildren(...(r.readAs ? ['Read as ', h('code', { text: r.readAs }), r.notes.length ? ` · ${r.notes.join(' · ')}` : ''] : []));
    validate(); showSelected(); changed();
    clearTimeout(eqTimer);
    eqTimer = setTimeout(paintEq, 120);
  });
  const insert = (text) => {
    const s = eq.selectionStart ?? eq.value.length, e = eq.selectionEnd ?? s;
    eq.setRangeText(text, s, e, 'end');
    eq.focus();
    eq.dispatchEvent(new Event('input'));
  };
  const chips = h('div', { class: 'vars-inline' },
    ...['tau', 'f', 'beat', 'r'].map((v) => h('button', { text: v, title: VARIABLES[v], onclick: () => insert(v) })),
    ...['sin(TAU*f*tau)', 'exp(-tau*8)', 'noise()', 'saw(f*tau)'].map((v) => h('button', { text: v, onclick: () => insert(v) })));
  const examples = custom ? h('div', { class: 'vars-inline examples' }, h('span', { text: 'Start from' }),
    ...LAB_EXAMPLES.map(([label, ex]) => h('button', { text: label, title: ex, onclick: () => { eq.value = ex; eq.dispatchEvent(new Event('input')); paintEq(); hearSelected(); } }))) : null;
  const reference = h('details', { class: 'ref' }, h('summary', { text: 'What can I use?' }),
    h('dl', {}, ...Object.entries(VARIABLES).flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])),
    h('p', { class: 'small' }, 'Functions: ', h('code', { text: [...Object.keys(FUNCTIONS), ...Object.keys(CONSTANTS)].join(' ') })),
    h('p', { class: 'small', text: 'Oscillators take a phase in cycles: saw(f*tau), sqr(f*tau, 0.25), tri(f*tau). noise() is white noise, ad(tau, attack, decay) an envelope, a ^ b a power, c ? a : b picks a or b.' }));
  const textEditor = h('details', { class: 'as-text' },
    h('summary', { text: '✎ Type your own equation' }),
    h('div', { class: 'as-text-body' }, eq, err, readAsLine, examples,
      h('div', { class: 'insert' }, h('span', { text: 'Insert' }), chips),
      h('p', { class: 'small', text: 'τ (tau) is the time since the note started, f its pitch. Paste math as you would write it (2πft, e^{-3t}, x², LaTeX) and it is read for you.' }),
      reference));
  if (custom || t._editText) textEditor.open = true;
  paintEq();
  // Clicking the typeset equation (away from its numbers) opens it as text.
  eqHolder.addEventListener('click', (e) => {
    if (e.target.closest('.scrub')) return;
    t._mathOpen = true; paintMathOpen();
    textEditor.open = true;
    eq.focus();
  });
  eqHolder.title = 'Click to type your own equation';
  textEditor.addEventListener('toggle', () => { t._editText = textEditor.open; });
  validate();

  // Plain controls: one slider per number the sound has, named in words. They and the
  // equation's draggable numbers are the same values, so moving one moves the other.
  const sliders = {};
  const shape = h('div', { class: 'shape' });
  const paramIds = Object.keys(t.params);
  for (const id of paramIds) {
    const [min, max] = rangeOf(t, id);
    const log = min > 0 && max / min >= 20;
    const toN = (v) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min || 1));
    const fromN = (n) => +(log ? min * (max / min) ** n : min + (max - min) * n).toPrecision(3);
    const input = h('input', { type: 'range', min: 0, max: 1000, step: 1, 'aria-label': friendlyName(id) });
    const out = h('output', {});
    const show = (v) => { input.value = String(Math.round(Math.min(1, Math.max(0, toN(v))) * 1000)); out.value = fmt(v); };
    show(t.params[id]);
    input.addEventListener('input', () => {
      t.params[id] = fromN(+input.value / 1000);
      out.value = fmt(t.params[id]);
      did('shape');
      paintEq(); showSelected(); changed();
    });
    input.addEventListener('dblclick', () => { const v = byId[t.instrument]?.params[id]?.value; if (v != null) { t.params[id] = v; show(v); paintEq(); showSelected(); changed(); } });
    sliders[id] = show;
    shape.append(h('label', { class: 'slider' }, h('span', { class: 'slider-name', text: friendlyName(id), title: `${id} in the equation` }), input, out));
  }
  if (!paramIds.length) shape.append(h('p', { class: 'small', text: 'This sound has no sliders yet. Open the math to change it, or make any letter in it a number you can drag.' }));

  // The plot: the equation drawn over time, swept as it plays
  const plotCanvas = h('canvas', { class: 'big-plot', role: 'img', 'aria-label': `Plot of ${t.name}'s equation over time` });
  const plotLabel = h('span', { class: 'plot-status' });
  selPlot = { el: box, canvas: plotCanvas, label: plotLabel, cache: null, track: t };

  // Rhythm: how long a step is, rhythms made from math, notes, the pattern as text
  const rate = h('select', { 'aria-label': 'Step length' });
  const rates = rateOptions();
  if (!rates.has(t.rate ?? 4)) rates.set(t.rate ?? 4, `${fmt(t.rate ?? 4)} per beat`);
  for (const [v, label] of rates) rate.add(new Option(label.replace('square', 'step').replace('squares', 'steps'), v));
  rate.value = String(t.rate ?? 4);
  rate.addEventListener('change', () => { t.rate = +rate.value; paintRing(rows[selected]); changed({ now: true }); });

  const patternInput = h('input', { class: 'pattern', spellcheck: 'false', 'aria-label': 'Pattern as text' });
  patternInput.value = t.pattern ?? '';
  patternInput.addEventListener('change', () => {
    t.pattern = patternInput.value.trim();
    let bad = false;
    try { parsePattern(t.pattern); } catch { bad = true; }
    patternInput.classList.toggle('bad', bad);
    picked = null;
    paintRing(rows[selected]); changed({ now: true });
  });

  // Notes: a piano keyboard for any sound with pitch. A key plays the note with this sound;
  // with a lit step picked on the ring, it sets that step's note (shift adds it to the chord).
  let noteEditor = null;
  const pitched = isMelodic(t) || ['bass', 'keys', 'pads'].includes(kind);
  if (pitched) {
    const cur = tokensOf(t);
    const tok = picked && picked.track === t ? cur.toks[picked.token] : null;
    const stepNotes = tok && isHit(tok) && isNote(tok) ? tok.split('+') : [];
    const midiOf = (n) => { const f = noteToFreq(n); return f ? Math.round(69 + 12 * Math.log2(f / 440)) : null; };
    const nameOf = (m) => NAMES[m % 12] + (Math.floor(m / 12) - 1);
    const lit = new Set(stepNotes.map(midiOf));
    const home = midiOf(stepNotes[0] ?? freqName(defaultFreq(t))) ?? 57;
    t._octave ??= Math.max(1, Math.min(6, Math.floor(home / 12) - 1 - (home % 12 < 5 ? 1 : 0)));
    const lowC = (t._octave + 1) * 12;
    const keys = h('div', { class: 'keys', role: 'group', 'aria-label': 'Piano keyboard' });
    let white = 0;
    for (let m = lowC; m < lowC + 24 + 1; m++) {
      const black = [1, 3, 6, 8, 10].includes(m % 12);
      const name = nameOf(m);
      const letter = PIANO_KEYS[m - lowC];
      const key = h('button', {
        class: `key ${black ? 'black' : 'white'}${lit.has(m) ? ' lit' : ''}`, 'aria-label': name,
        title: letter ? `${name} · key ${letter.toUpperCase()}` : name, 'data-off': m - lowC,
        style: black ? `left: calc(${white} * var(--kw) - var(--bw) / 2)` : '',
        'aria-pressed': String(lit.has(m)),
      }, letter ? h('kbd', { text: letter === ';' ? ';' : letter.toUpperCase() }) : null,
        !black && m % 12 === 0 ? h('small', { text: name }) : null);
      key.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        key.classList.add('down');
        hearEquation({ equation: t.equation, params: t.params, f: noteToFreq(name), secs: PLOT_SECONDS[kind], sweep: true });
        if (tok && isHit(tok)) {
          const c = tokensOf(t);
          const now = c.toks[picked.token];
          const notes = isNote(now) ? now.split('+') : [];
          c.toks[picked.token] = e.shiftKey && notes.length
            ? (notes.includes(name) ? notes.filter((x) => x !== name) : [...notes, name]).join('+') || name
            : name;
          setTokens(t, false, c.toks);
          paintRing(rows[selected]);
          changed({ now: true });
          requestAnimationFrame(buildInspector);
        }
      });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) key.addEventListener(ev, () => key.classList.remove('down'));
      keys.append(key);
      if (!black) white++;
    }
    keys.style.setProperty('--n', white);
    const shift = (d) => { t._octave = Math.max(0, Math.min(7, t._octave + d)); buildInspector(); };
    const head = h('div', { class: 'keys-head' },
      tok && isHit(tok)
        ? h('div', { class: 'note-now' }, h('span', { text: `Step ${picked.token + 1}` }), h('b', { text: tok }))
        : h('p', { class: 'small', text: isMelodic(t) ? 'Play it with your keyboard (A S D F…) or tap the keys. To change a note in the beat, tap a lit square in its row first: the next key you play sets it.' : 'Play it with your keyboard (A S D F…) or tap the keys to hear it at any pitch.' }),
      h('div', { class: 'btn-row' },
        h('button', { class: 'chip-btn', text: '‹ Lower', 'aria-label': 'Show a lower octave', title: 'Lower octave (Z)', onclick: () => shift(-1) }),
        h('button', { class: 'chip-btn', text: 'Higher ›', 'aria-label': 'Show a higher octave', title: 'Higher octave (X)', onclick: () => shift(1) })));
    let stepTools = null;
    if (tok && isHit(tok)) {
      const edit = (fn) => {
        const c = tokensOf(t);
        c.toks[picked.token] = fn(c.toks[picked.token]);
        setTokens(t, false, c.toks);
        paintRing(rows[selected]); buildInspector(); changed({ now: true });
      };
      stepTools = h('div', { class: 'btn-row' },
        h('button', { class: 'chip-btn', text: '♭ down', title: 'One semitone lower', onclick: () => edit((x) => transpose(x, -1)) }),
        h('button', { class: 'chip-btn', text: '♯ up', title: 'One semitone higher', onclick: () => edit((x) => transpose(x, 1)) }),
        h('button', { class: 'chip-btn', text: 'Octave −', onclick: () => edit((x) => transpose(x, -12)) }),
        h('button', { class: 'chip-btn', text: 'Octave +', onclick: () => edit((x) => transpose(x, 12)) }),
        h('button', { class: 'chip-btn danger', text: 'Remove note', onclick: () => { edit(() => '.'); picked = null; buildInspector(); } }),
        h('span', { class: 'small', text: 'Shift + key adds a note to the chord.' }));
    }
    noteEditor = h('div', { class: 'note-editor' }, head, keys, stepTools);
  }

  // Math rhythms: Euclidean, polyrhythms, Fibonacci, primes, the golden ratio or your own rule.
  // The settings live on the track as _rhythm (in memory only; the pattern is what's saved).
  const rhythmPick = h('select', { 'aria-label': 'Math rhythm' });
  rhythmPick.add(new Option('By hand (tap the steps)', ''));
  for (const [id, g] of Object.entries(RHYTHMS)) rhythmPick.add(new Option(g.label, id));
  rhythmPick.value = t._rhythm?.kind ?? '';
  const rhythmInputs = h('div', { class: 'rhythm-inputs' });
  const rhythmErr = h('div', { class: 'err' });
  const applyRhythm = ({ undo = false } = {}) => {
    const r = t._rhythm;
    if (!r) return;
    let hits;
    try { hits = makeRhythm(r.kind, r.opts); rhythmErr.textContent = ''; }
    catch (e) { rhythmErr.textContent = e.message; return; }
    const before = t.pattern;
    const own = tokensOf(t).toks.filter(isNote);
    const pitched = isMelodic(t) || (!(t.pattern ?? '').trim() && ['bass', 'keys', 'pads'].includes(kindOf(t)));
    const notes = pitched ? (own.length ? own : [kindOf(t) === 'bass' ? 'C2' : 'C4']) : null;
    t.pattern = toPattern(hits, notes);
    patternInput.value = t.pattern;
    picked = null;
    paintRing(rows[selected]);
    changed({ now: true });
    if (undo) toast(`${RHYTHMS[r.kind].label} applied`, { label: 'Undo', run: () => { t.pattern = before; t._rhythm = null; paintRing(rows[selected]); buildInspector(); changed({ now: true }); } });
  };
  const paintRhythmInputs = () => {
    rhythmInputs.replaceChildren();
    const r = t._rhythm;
    if (!r) return;
    const numIn = (key, label, min, max) => {
      const input = h('input', { type: 'number', min, max, step: 1, value: r.opts[key], 'aria-label': label });
      input.addEventListener('input', () => { if (input.value === '') return; r.opts[key] = +input.value; applyRhythm(); });
      rhythmInputs.append(h('label', { class: 'num' }, h('span', { text: label }), input));
    };
    for (const [key, [label, , min, max]] of Object.entries(RHYTHMS[r.kind].inputs)) numIn(key, label, min, max);
    numIn('rotate', 'rotate', -64, 64);
    if (r.kind === 'equation') {
      const rule = h('input', { class: 'pattern', spellcheck: 'false', value: r.opts.equation ?? 'i % 3 == 0', 'aria-label': 'Rhythm rule' });
      rule.addEventListener('input', () => { r.opts.equation = rule.value; applyRhythm(); });
      rhythmInputs.append(h('label', { class: 'field rule' }, h('span', { text: 'Hit when (i = step, n = steps)' }), rule));
    }
  };
  const setRhythm = (kindId, opts) => {
    if (!kindId) { t._rhythm = null; paintRhythmInputs(); return; }
    const defaults = Object.fromEntries(Object.entries(RHYTHMS[kindId].inputs).map(([k, [, v]]) => [k, v]));
    t._rhythm = { kind: kindId, opts: { ...defaults, rotate: 0, ...opts } };
    rhythmPick.value = kindId;
    paintRhythmInputs();
    applyRhythm({ undo: true });
  };
  rhythmPick.addEventListener('change', () => setRhythm(rhythmPick.value));
  const rhythmPresets = h('div', { class: 'vars-inline rhythm-presets' },
    ...RHYTHM_PRESETS.map(([label, kindId, opts]) => h('button', { text: label, title: `${RHYTHMS[kindId].label}`, onclick: () => setRhythm(kindId, opts) })));
  paintRhythmInputs();

  // Effects, tucked away
  const fx = h('div', { class: 'knobs' });
  const fxKnob = (label, key, min, max, scale, off, format, title) => fx.append(knob({
    label, min, max, value: t[key] ?? off, reset: byId[t.instrument]?.[key] ?? off, scale, format, title,
    onInput: (v) => { t[key] = v; changed(); },
  }));
  const hz = (v) => (v <= 0 ? 'off' : `${fmt(v)}Hz`);
  fxKnob('low-pass', 'lp', 60, 18000, 'off-log', 0, hz, 'Low-pass filter: darker as you turn it down. Off at zero.');
  fxKnob('high-pass', 'hp', 30, 12000, 'off-log', 0, hz, 'High-pass filter: thinner as you turn it up. Off at zero.');
  fxKnob('echo', 'echo', 0, 0.9, 'lin', 0, (v) => `${Math.round(v * 100)}%`, 'Echo feedback');
  fxKnob('pan', 'pan', -1, 1, 'lin', 0, (v) => (Math.abs(v) < 0.02 ? 'C' : `${v < 0 ? 'L' : 'R'}${Math.round(Math.abs(v) * 100)}`), 'Left / right');
  const fxBox = h('details', { class: 'fold' }, h('summary', {}, h('b', { text: 'Effects' }), h('span', { text: 'filters, echo, pan · volume is on the mixer' })), fx);
  if (t._fxOpen) fxBox.open = true;
  fxBox.addEventListener('toggle', () => { t._fxOpen = fxBox.open; });

  // The math, in the corner: small and live while you use the sliders; open it to work on it.
  const mathToggle = h('button', { class: 'math-toggle chip-btn', type: 'button' });
  const mathPanel = h('div', { class: 'math math-panel' },
    h('div', { class: 'math-head' }, h('span', { class: 'math-title' }, h('i', { text: 'f' }), ' The math'), mathToggle),
    eqHolder,
    h('div', { class: 'plot-box' }, plotCanvas,
      h('div', { class: 'plot-foot' }, plotLabel, h('span', {}, h('i', { text: 'τ' }), ' = time since the note started'))),
    h('div', { class: 'math-more' },
      h('p', { class: 'cue', text: 'Drag any number in the equation, left or right, to reshape the sound. Double-click puts it back.' }),
      textEditor));
  const paintMathOpen = () => {
    mathPanel.classList.toggle('open', !!t._mathOpen);
    mathToggle.textContent = t._mathOpen ? 'Close' : 'Open ⤢';
    mathToggle.setAttribute('aria-expanded', String(!!t._mathOpen));
  };
  if (custom || !paramIds.length) t._mathOpen ??= true;
  mathToggle.addEventListener('click', () => { t._mathOpen = !t._mathOpen; paintMathOpen(); });
  paintMathOpen();

  // Steps 1 2 3 along the top; only the current one shows, so nothing scrolls out of sight.
  // Tapping one of its notes in the beat jumps to Notes; otherwise the last step you were on.
  const tappedNote = picked && picked.track === t && noteEditor;
  const open = tappedNote ? 'notes' : (t._sec && (t._sec !== 'notes' || noteEditor) ? t._sec : 'sound');
  const steps = [];
  const section = (id, n, title, sub, ...body) => {
    const pane = h('div', { class: `sec-pane sec-${id}`, 'data-sec': id, role: 'tabpanel', 'aria-label': `${n}. ${title}` },
      h('p', { class: 'sec-lead' }, h('b', { text: `${n}. ${title}: ` }), sub), ...body);
    steps.push({ id, n, title, pane });
    return pane;
  };
  let n = 0;
  box.append(...[
    h('div', { class: 'card-head' },
      h('span', { class: 'dot' }),
      h('div', { class: 'who' }, nameInput, h('label', { class: 'from' }, soundPick)),
      h('div', { class: 'acts' }, hear, soloBtn,
        h('button', { class: 'chip-btn danger', text: 'Remove', title: `Remove ${t.name}`, onclick: () => removeTrack(selected) }))),
    section('sound', ++n, 'Sound', 'drag a slider and listen.',
      h('div', { class: 'card-top' }, h('div', { class: 'shape-box' }, shape), mathPanel),
      fxBox),
    noteEditor ? section('notes', ++n, 'Notes', 'pick which notes it plays.', h('div', { class: 'notes' }, noteEditor)) : null,
    section('rhythm', ++n, 'Rhythm', 'choose when it plays: tap squares in the beat, or let math write it.',
      h('div', { class: 'field' }, h('span', { text: 'Let math write it' }), rhythmPresets),
      h('div', { class: 'two' },
        h('label', { class: 'field' }, h('span', { text: 'Rule' }), rhythmPick),
        h('label', { class: 'field' }, h('span', { text: 'Each step is' }), rate)),
      rhythmInputs, rhythmErr,
      h('details', { class: 'adv' }, h('summary', { text: 'Edit the pattern as text' }), patternInput,
        h('p', { class: 'small', text: isMelodic(t) ? 'Notes like C3, chords like C3+E3+G3, . to wait, - to stop.' : 'x plays, . waits.' }))),
  ].filter(Boolean));
  // the step bar, and Back / Next at the foot of each step
  const bar = h('div', { class: 'stepbar', role: 'tablist', 'aria-label': 'Steps' });
  const show = (id) => {
    if (!steps.some((s) => s.id === id)) id = 'sound';
    t._sec = id;
    for (const s of steps) {
      s.pane.hidden = s.id !== id;
      s.tab.setAttribute('aria-selected', String(s.id === id));
      s.tab.classList.toggle('done', steps.indexOf(s) < steps.findIndex((x) => x.id === id));
    }
  };
  steps.forEach((s, k) => {
    s.tab = h('button', { class: 'step-tab', type: 'button', role: 'tab', onclick: () => show(s.id) },
      h('span', { class: 'sec-n', text: String(s.n) }), h('span', { text: s.title }));
    bar.append(s.tab);
    const prev = steps[k - 1], next = steps[k + 1];
    s.pane.append(h('div', { class: 'step-nav' },
      prev ? h('button', { class: 'ghost', type: 'button', text: `← ${prev.n}. ${prev.title}`, onclick: () => show(prev.id) }) : h('span'),
      next ? h('button', { class: 'cta step-next', type: 'button', text: `Next: ${next.n}. ${next.title} →`, onclick: () => show(next.id) })
        : h('button', { class: 'cta step-next', type: 'button', text: '✓ Done with this sound', onclick: () => { show(steps[0].id); toast('Tap another sound\'s name, or press Done · Listen at the top'); } })));
  });
  box.querySelector('.card-head').after(bar);
  box._show = show;
  show(open);
}

function shuffle(t) {
  for (const k of Object.keys(t.params)) {
    const [min, max] = rangeOf(t, k);
    const r = Math.random();
    t.params[k] = +(min > 0 && max / min >= 20 ? min * (max / min) ** r : min + (max - min) * r).toPrecision(3);
  }
}

/** Tint the page's accents with the selected sound's colour. */
function showSelected() {
  const t = song.tracks[selected];
  if (!t) return;
  const kindColor = { drums: '--magenta', bass: '--amber', keys: '--cyan', pads: '--violet', fx: '--lime' }[kindOf(t)];
  document.documentElement.style.setProperty('--c', `var(${kindColor})`);
}

// --- The centre of the orbit: a circular scope around the play button ---------------
// Playing, it draws the live sound wrapped around a circle; stopped, the selected sound's
// equation, breathing slowly. The hand sweeps the bar; lit steps flash as they play.

const scope = $('#scope');
const timeData = new Float32Array(2048);
let lastCol = -1;
let idleWave = null;
const still = matchMedia('(prefers-reduced-motion: reduce)');

function drawScope(now) {
  if (!scope) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(scope.clientWidth * dpr);
  if (!w) return;
  if (scope.width !== w) { scope.width = w; scope.height = w; }
  const g = scope.getContext('2d');
  g.clearRect(0, 0, w, w);
  const cx = w / 2, base = (w * O.hole * 0.75) / 1000, amp = (w * O.hole * 0.19) / 1000;
  const color = getComputedStyle(document.documentElement).getPropertyValue('--c').trim() || '#00e5ff';
  let s = null, n = 0, start = 0, gain = 1;
  if (player.playing && player.analyser) {
    player.analyser.getFloatTimeDomainData(timeData);
    for (let k = 1; k < 1024; k++) if (timeData[k - 1] < 0 && timeData[k] >= 0) { start = k; break; }
    s = timeData; n = 720;
  } else if (mine.focused && mine.draft) {
    const d = mine.draft;
    const key = `draft|${d.equation}|${song.bpm}`;
    if (idleWave?.key !== key) {
      const out = sampleCurve(d.equation, d.params, noteToFreq(MY_NOTE), 0.03, 720);
      idleWave = { key, s: out };
    }
    s = idleWave.s; n = 720;
    gain = still.matches ? 0.9 : 0.8 + 0.2 * Math.sin(now / 700);
  } else {
    const t = song.tracks[selected];
    if (t && !problem(t)) {
      const key = `${t.equation}|${JSON.stringify(t.params)}|${song.bpm}`;
      if (idleWave?.key !== key) {
        try { idleWave = { key, s: voiceSamples(t, 720, { drums: 0.3, fx: 0.4, bass: 0.04, keys: 0.02, pads: 0.02 }[kindOf(t)]) }; }
        catch { idleWave = { key, s: null }; }
      }
      s = idleWave.s; n = 720;
      gain = still.matches ? 0.9 : 0.8 + 0.2 * Math.sin(now / 700);
    }
  }
  // faint guide circle
  g.strokeStyle = 'rgba(255,255,255,0.06)';
  g.lineWidth = dpr;
  g.beginPath(); g.arc(cx, cx, base, 0, Math.PI * 2); g.stroke();
  if (!s) return;
  g.beginPath();
  for (let k = 0; k <= n; k++) {
    const v = Math.max(-1.3, Math.min(1.3, s[start + (k % n)] || 0)) * gain;
    const a = (k / n) * Math.PI * 2 - Math.PI / 2;
    const r = base + v * amp;
    const x = cx + r * Math.cos(a), y = cx + r * Math.sin(a);
    k ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath();
  g.fillStyle = color; g.globalAlpha = 0.08; g.fill();
  g.globalAlpha = player.playing ? 1 : 0.7;
  g.strokeStyle = color; g.shadowColor = color; g.shadowBlur = 14 * dpr; g.lineWidth = 2.2 * dpr;
  g.stroke();
  g.globalAlpha = 1; g.shadowBlur = 0;
}

function frame(now) {
  requestAnimationFrame(frame);
  // While the record is up, the editor underneath is hidden: only keep the levels the record reads.
  if (document.documentElement.classList.contains('listening')) { paintMeters(player.playing ? player.position : null); return; }
  drawScope(now);
  if (!player.playing) { paintMeters(null); updateMonitor(null); return; }
  const pos = player.position;
  paintMeters(pos);
  const spb = 60 / song.bpm;
  const barLen = meter().B * spb;
  const loop = song.bars * barLen;
  const lp = pos % loop;
  const bar = Math.floor(lp / barLen);
  const inBar = (lp % barLen) / barLen;
  if (bar !== playingBar) {
    playingBar = bar;
    if (follow && bar !== viewBar) showBar(bar); else paintBarnav();
  }
  // the playhead slides along the bar shown; it hides while another bar is on screen
  const grid = $('#orbit');
  grid.style.setProperty('--ph', inBar.toFixed(4));
  grid.classList.toggle('ph-away', bar !== viewBar);
  $('#clock').value = `${Math.floor(pos / 60)}:${(pos % 60).toFixed(1).padStart(4, '0')}`;
  const col = Math.floor(inBar * colsPerBar());
  const key = bar === viewBar ? col : -2;
  if (key !== lastCol) {
    lastCol = key;
    for (const r of rows) {
      r.nowCell?.classList.remove('now');
      const c = key >= 0 ? r.cellEls?.[Math.floor(col / r.span)] : null;
      if (c?.classList.contains('on') && col % r.span === 0) { c.classList.add('now'); r.nowCell = c; } else r.nowCell = null;
    }
  }
  updateMonitor(lp);
}

// --- Equation lab: paste an equation, hear it, plot it, add it -----------------------

const LAB_EXAMPLES = [
  ['Plucked sine', 'sin(TAU*f*tau) * exp(-tau*4)'],
  ['Kick drop', 'sin(TAU*(50*tau + 4*(1 - exp(-30*tau)))) * exp(-6*tau)'],
  ['Soft piano', '(sin(TAU*f*tau) + 0.4*sin(TAU*2.003*f*tau)*exp(-tau*3)) * exp(-tau*1.5) * (1 - exp(-tau*300))'],
  ['Major chord', '(sin(TAU*f*tau) + sin(TAU*1.26*f*tau) + sin(TAU*1.5*f*tau)) / 3 * exp(-tau*1.5)'],
  ['Wobble bass', 'saw(f*tau) * (0.5 + 0.5*sin(TAU*4*tau))'],
  ['Siren', 'sin(TAU*f*tau + 150*sin(TAU*1.5*tau))'],
  ['Laser', 'sqr(1800*tau - 5000*tau^2) * exp(-tau*6)'],
  ['Noise hat', 'noise() * exp(-tau*40)'],
  ['Textbook math', 'y = e^{-3t} \\sin(2\\pi f t)'],
];
/** "Write your own" in the add sheet: jump to the equation bar under the circle. */
function newSound() {
  reveal('math');
  setStudio('write');
  const bar = $('#mathbar');
  if (matchMedia('(max-width: 900px)').matches) bar.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  mine.input.focus({ preventScroll: true });
  bar.classList.remove('flash'); void bar.offsetWidth; bar.classList.add('flash');
}

/** Play one note of an equation on its own. When it is the selected sound, its plot sweeps along. */
async function hearEquation({ equation, params, f, secs, sweep = false }) {
  unlockAudio();
  const ctx = player.ctx ?? (previewCtx ??= new AudioContext());
  await ctx.resume();
  const len = secs * 2;
  const { left, right } = renderSong({
    bpm: song.bpm, duration: len, fadeOut: 0.02,
    tracks: [{ name: 'Preview', equation, params, at: [0], note: freqName(f), len, gain: 0.9 }],
  }, { sampleRate: ctx.sampleRate });
  const buffer = ctx.createBuffer(2, left.length, ctx.sampleRate);
  buffer.copyToChannel(left, 0);
  buffer.copyToChannel(right, 1);
  try { previewSrc?.stop(); } catch {}
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const g = ctx.createGain();
  g.gain.value = +$('#volume').value;
  src.connect(g).connect(ctx.destination);
  src.start();
  previewSrc = src;
  preview = sweep ? { ctx, start: ctx.currentTime, len: secs, f } : null;
}
function hearSelected() {
  const t = song.tracks[selected];
  if (!t || problem(t)) return;
  hearEquation({ equation: t.equation, params: t.params, f: defaultFreq(t), secs: PLOT_SECONDS[kindOf(t)], sweep: true });
}

// --- Your own sound: type any equation under the circle, hear it, add it ----------------

const mine = { input: $('#my-eq'), status: $('#my-status'), draft: null };
const MY_NOTE = 'A3';

/** Read typed math (as code or as everyday math); unknown names become numbers set to 1. */
function readOwn(text) {
  let eq = text.trim();
  const params = {};
  let readAs = null, notes = [];
  if (!eq) return { error: 'empty' };
  for (let k = 0; k < 9; k++) {
    const r = interpret(eq, Object.keys(params));
    if (r.readAs) { eq = r.equation; readAs = r.readAs; notes = r.notes; }
    if (!r.error) return { equation: eq, params, readAs, notes, error: null };
    const m = /^Unknown name "(\w+)"$/.exec(r.error);
    if (m && isParamName(m[1]) && k < 8) { params[m[1]] = 1; continue; }
    return { error: r.error };
  }
  return { error: 'Too many unknown names' };
}

/** The studio's big plot of the equation being written; tau sweeps it while it plays. */
let draftPlot = null, draftSweep = null;
function paintDraft(tau = null) {
  const canvas = $('#my-plot');
  const r = mine.draft;
  $('#my-plot-empty').hidden = !!r;
  if (!r || !canvas.clientWidth) { canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height); draftPlot = null; return; }
  const f = noteToFreq(MY_NOTE), secs = /\bf\b/.test(r.equation) ? 1 : 0.5;
  const key = `${r.equation}|${JSON.stringify(r.params)}|${canvas.clientWidth}x${canvas.clientHeight}`;
  if (draftPlot?.key !== key) {
    const samples = sampleCurve(r.equation, r.params, f, secs, Math.max(400, canvas.clientWidth * 8));
    draftPlot = { key, ...renderPlot(canvas, samples, secs, getComputedStyle(document.documentElement).getPropertyValue('--lime').trim() || '#b6ff3c') };
  }
  drawPlot(canvas, draftPlot, tau);
}
function sweepDraft() {
  if (!draftSweep) return;
  const tau = draftSweep.ctx.currentTime - draftSweep.start;
  if (tau > (draftPlot?.secs ?? 1)) { draftSweep = null; paintDraft(null); $('#mathbar').classList.remove('hearing'); return; }
  paintDraft(tau);
  requestAnimationFrame(sweepDraft);
}
new ResizeObserver(() => paintDraft()).observe($('#my-plot'));

function paintOwn() {
  const r = readOwn(mine.input.value);
  const st = mine.status;
  st.textContent = '';
  st.className = 'mb-status';
  $('#my-add').disabled = $('#my-hear').disabled = !!r.error;
  if (r.error === 'empty') {
    mine.draft = null; paintDraft();
    st.textContent = 'τ is the time since the note started, f its pitch. Write it like a textbook, Desmos or LaTeX.';
    return;
  }
  if (r.error) { mine.draft = null; paintDraft(); st.classList.add('bad'); st.textContent = r.error; return; }
  mine.draft = r;
  paintDraft();
  st.classList.add('ok');
  st.append('✓ Plays');
  if (r.readAs) st.append(' · read as ', h('code', { text: r.readAs }));
  const names = Object.keys(r.params);
  if (names.length) st.append(` · ${names.join(', ')} ${names.length > 1 ? 'become numbers' : 'becomes a number'} you can drag`);
}

function addOwn() {
  const r = readOwn(mine.input.value);
  if (r.error) { paintOwn(); mine.input.focus(); return; }
  if (song.tracks.length >= 16) { toast('16 sounds is the most a beat can have'); return; }
  const taken = new Set(song.tracks.map((t) => t.name));
  let name = 'My sound';
  for (let n = 2; taken.has(name); n++) name = `My sound ${n}`;
  const usesPitch = /\bf\b/.test(r.equation);
  const G = meter().G;
  // one hit on every beat, so you hear it in the beat straight away
  const pattern = usesPitch
    ? Array.from({ length: colsPerBar() }, (_, i) => (i % G === 0 ? MY_NOTE : '.')).join(' ')
    : Array.from({ length: colsPerBar() }, (_, i) => (i % G === 0 ? 'x' : '.')).join('');
  song.tracks.push({
    name, equation: r.equation, params: r.params,
    ranges: Object.fromEntries(Object.keys(r.params).map((k) => [k, [0, 10]])),
    pattern, rate: G, note: MY_NOTE, gain: 0.7, pan: 0,
  });
  selected = song.tracks.length - 1;
  picked = null;
  buildGrid(); setStudio('sound'); buildInspector(); showSelected(); changed({ now: true });
  if (!player.playing) hearSelected();
  mine.input.value = '';
  paintOwn();
  const lane = rows[selected]?.el;
  lane?.classList.add('arrived'); setTimeout(() => lane?.classList.remove('arrived'), 1400);
  toast(`Added ${name}: it plays on every beat. Tap its row to change that.`);
  did('own');
}

mine.input.addEventListener('input', paintOwn);
mine.input.addEventListener('blur', () => { mine.focused = false; });
mine.input.addEventListener('focus', () => { mine.focused = true; });
$('#mathbar').addEventListener('submit', (e) => { e.preventDefault(); addOwn(); });
$('#my-hear').addEventListener('click', async () => {
  const r = mine.draft;
  if (!r) return;
  window.track?.('studio: hear equation');
  await hearEquation({ equation: r.equation, params: r.params, f: noteToFreq(MY_NOTE), secs: 1 });
  const ctx = player.ctx ?? previewCtx;
  draftSweep = { ctx, start: ctx.currentTime };
  $('#mathbar').classList.add('hearing');
  requestAnimationFrame(sweepDraft);
});
for (const [label, ex] of LAB_EXAMPLES) {
  $('#my-try').append(h('button', { type: 'button', text: label, title: ex, onclick: () => { mine.input.value = ex; paintOwn(); $('#my-hear').click(); } }));
}
if (!mine.input.value) mine.input.value = 'sin(2π f τ) · e^(−4τ)';
paintOwn();

// --- Transport and actions ---------------------------------------------------------

function toast(text, action) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast', role: 'status' }, text);
  if (action) el.append(h('button', { text: action.label, onclick: () => { el.remove(); action.run(); } }));
  document.body.append(el);
  setTimeout(() => el.remove(), action ? 6000 : 2200);
}

/** Remove a sound, with an Undo in the toast. */
function removeTrack(i) {
  const [gone] = song.tracks.splice(i, 1);
  if (!gone) return;
  selected = Math.max(0, Math.min(selected > i ? selected - 1 : selected, song.tracks.length - 1));
  picked = null;
  buildGrid(); buildInspector(); showSelected(); changed({ now: true });
  toast(`Removed ${gone.name}`, { label: 'Undo', run: () => {
    song.tracks.splice(Math.min(i, song.tracks.length), 0, gone);
    selected = i;
    buildGrid(); buildInspector(); showSelected(); changed({ now: true });
  } });
}

// iPhones play Web Audio on the ringer channel, so the silent switch mutes it. Ask for media
// playback instead (Safari 17+); older iOS needs a silent <audio> loop started from a tap.
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
let silentLoop = null;
function unlockAudio() {
  if (navigator.audioSession || silentLoop) return;
  const quiet = new Float32Array(4410);
  silentLoop = new Audio(URL.createObjectURL(new Blob([toWav(quiet, quiet, 44100)], { type: 'audio/wav' })));
  silentLoop.loop = true;
  silentLoop.setAttribute('playsinline', '');
  silentLoop.play().catch(() => { silentLoop = null; });
}

async function play() {
  unlockAudio();
  await player.play(playable());
  player.volume = +$('#volume').value;
  $('#play').classList.add('on');
  $('#play-label').textContent = 'Stop';
  $('#play').setAttribute('aria-label', 'Stop');
  $('#orbit').classList.add('playing');
  paintBarnav();
  did('play');
}
function stop() {
  player.stop();
  $('#play').classList.remove('on');
  $('#play-label').textContent = 'Play';
  $('#play').setAttribute('aria-label', 'Play');
  $('#orbit').classList.remove('playing');
  for (const r of rows) r.nowCell?.classList.remove('now');
  lastCol = -1;
  playingBar = -1;
  paintBarnav();
  did('stop');
}

$('#play').addEventListener('click', () => (player.playing ? stop() : play()));
$('#volume').addEventListener('input', (e) => { player.volume = +e.target.value; });
$('#bpm').addEventListener('change', (e) => { song.bpm = num(e.target.value, 40, 220, 120); e.target.value = song.bpm; changed({ now: true }); });
$('#bars').addEventListener('change', (e) => { song.bars = +e.target.value; viewBar = Math.min(viewBar, song.bars - 1); buildGrid(); paintMeter(); changed({ now: true }); });

/** Move a pattern to a new step length, keeping every hit at the same moment (as near as the new grid allows). */
function resample(t, toRate) {
  const from = t.rate ?? 4;
  const { compact, toks } = tokensOf(t);
  const len = Math.max(1, Math.round((toks.length * toRate) / from));
  const out = Array(len).fill('.');
  toks.forEach((tok, i) => {
    if (tok === '.' || tok === '_') return;
    const j = Math.round((i * toRate) / from);
    if (j < len && out[j] === '.') out[j] = tok;
  });
  t.rate = toRate;
  setTokens(t, compact, out);
}

/** Change beats per bar: each bar keeps its first beats, and new beats repeat the bar's opening. */
function rebar(t, oldB, newB) {
  const rate = t.rate ?? 4;
  if (Math.abs(rate - 1 / oldB) < 1e-9) { t.rate = 1 / newB; return; }   // one step per bar stays one per bar
  const per = oldB * rate, perNew = newB * rate;
  const { compact, toks } = tokensOf(t);
  if (!Number.isInteger(per) || !Number.isInteger(perNew) || toks.length % per) return;
  const out = [];
  for (let b = 0; b < toks.length / per; b++) {
    const bar = toks.slice(b * per, (b + 1) * per);
    for (let k = 0; k < perNew; k++) out.push(k < per ? bar[k] : bar[k % per]);
  }
  setTokens(t, compact, out);
}

function setMeter(B, G) {
  const prev = meter();
  if (B === prev.B && G === prev.G) return;
  const before = structuredClone(song.tracks);
  for (const t of song.tracks) {
    if (G !== prev.G && (t.rate ?? 4) > 1) resample(t, G);
    if (B !== prev.B) rebar(t, prev.B, B);
  }
  song.beatsPerBar = B;
  song.stepsPerBeat = G;
  picked = null;
  buildGrid(); buildInspector(); showSelected(); changed({ now: true });
  paintMeter();
  toast(`${B} beat${B > 1 ? 's' : ''} per bar · ${G} square${G > 1 ? 's' : ''} per beat`, { label: 'Undo', run: () => {
    song.tracks = before; song.beatsPerBar = prev.B; song.stepsPerBeat = prev.G;
    buildGrid(); buildInspector(); showSelected(); changed({ now: true }); paintMeter();
  } });
}
function paintMeter() {
  $('#beats').value = String(meter().B);
  $('#steps').value = String(meter().G);
  $('#bars').value = String(song.bars);
  const feel = { 1: 'quarters', 2: 'eighths', 3: 'triplets', 6: 'sextuplets', 8: '32nds' }[meter().G];
  $('#groove-sum').textContent = `${song.bars} bar${song.bars > 1 ? 's' : ''} · ${meter().B}/4${feel ? ` · ${feel}` : ''}`;
}
// The Groove menu closes when you click anywhere else, or press Escape.
document.addEventListener('click', (e) => { if (!e.target.closest('#groove')) $('#groove').open = false; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#groove').open) { $('#groove').open = false; $('#groove summary').focus(); } });
$('#beats').addEventListener('change', (e) => setMeter(+e.target.value, meter().G));
$('#steps').addEventListener('change', (e) => setMeter(meter().B, +e.target.value));
// The computer keyboard is a piano, like in a music app: the home row plays the white keys
// (A = C), the row above the black ones. Z and X move it down or up an octave. Shift adds to a chord.
const heldKeys = new Map();
function pianoTarget(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  if (e.target.closest?.('input, textarea, select, [contenteditable], [role=slider]')) return null;
  if (document.documentElement.classList.contains('listening') || document.querySelector('dialog[open]')) return null;
  if ($('#studio').dataset.mode !== 'sound' || !$('#studio').offsetParent) return null;
  return $('#inspector .keys');
}
document.addEventListener('keydown', (e) => {
  const keys = pianoTarget(e);
  if (!keys) return;
  const k = e.key.toLowerCase();
  if (k === 'z' || k === 'x') {
    e.preventDefault();
    if (!e.repeat) keys.closest('.note-editor')?.querySelector(`[aria-label="Show a ${k === 'z' ? 'lower' : 'higher'} octave"]`)?.click();
    return;
  }
  const off = PIANO_KEYS.indexOf(k);
  if (off < 0) return;
  e.preventDefault();
  if (e.repeat || heldKeys.has(k)) return;
  if (keys.closest('.sec-pane')?.hidden) $('#inspector')._show?.('notes'); // playing shows the Notes step so you see what you play
  const key = keys.querySelector(`.key[data-off="${off}"]`);
  if (!key) return;
  heldKeys.set(k, off);
  key.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, shiftKey: e.shiftKey }));
  window.track?.('studio: keyboard piano');
});
document.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (!heldKeys.has(k)) return;
  const off = heldKeys.get(k);
  heldKeys.delete(k);
  // the card may have been rebuilt since keydown (a note was set), so find the key again
  $(`#inspector .keys .key[data-off="${off}"]`)?.classList.remove('down');
});
addEventListener('blur', () => { heldKeys.clear(); for (const el of document.querySelectorAll('#inspector .key.down')) el.classList.remove('down'); });

document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.target.closest('input, textarea, select, button, [role=slider]')) return;
  e.preventDefault();
  player.playing ? stop() : play();
});

const songPick = $('#song');
// "My beat" is yours and is kept between visits; the examples are for listening and remixing.
const MINE_KEY = 'eq-mine-v1';
const LAST_KEY = 'eq-last-v1';      // the song you had open, and which menu entry it came from
const storedMine = () => { try { return JSON.parse(localStorage.getItem(MINE_KEY)); } catch { return null; } };
const hasHits = (s) => (s?.tracks ?? []).some((t) => { try { return parsePattern(t.pattern).some((x) => x.hit); } catch { return false; } });
let lastPick = 'mine';
songPick.add(new Option('My beat', 'mine'));
const exampleGroup = document.createElement('optgroup');
exampleGroup.label = 'Examples';
for (const [id, s] of Object.entries(SONGS)) exampleGroup.append(new Option(s.title, id));
songPick.append(exampleGroup);
songPick.add(new Option('New beat (start over)', 'blank'));
songPick.addEventListener('change', () => {
  if (songPick.value === 'shared' || songPick.value === 'feed') { lastPick = songPick.value; return; }
  if (songPick.value === 'blank') {
    const mine = lastPick === 'mine' ? song : storedMine();
    if (hasHits(mine) && !confirm('Start a new beat? This clears the one under My beat.')) { songPick.value = lastPick; return; }
    try { localStorage.removeItem(MINE_KEY); } catch {}
    songPick.value = 'mine';
  }
  lastPick = songPick.value;
  load(songPick.value === 'mine' ? (storedMine() ?? structuredClone(STARTER)) : structuredClone(SONGS[songPick.value]));
  changed({ now: true });
});

$('#random').addEventListener('click', () => { song.tracks.forEach(shuffle); buildInspector(); showSelected(); changed({ now: true }); toast('Every number shuffled'); });

// Inside a Claude artifact the page is sandboxed: no direct downloads, no fetch to the feed's
// database, and only plain #names survive in its URL. window.claude is the artifact runtime.
const inArtifact = typeof window.claude?.use === 'function';
const SITE_URL = 'https://ghanemja.github.io/equalizer/';
const fileBase = () => `equalizer-${(song.title || 'beat').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

// Artifact downloads take MP3 but not WAV, so encode with lamejs, loaded only when needed.
let lame;
const loadLame = () => lame ??= new Promise((ok, fail) => {
  const s = h('script', { src: 'https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js' });
  s.onload = () => ok(window.lamejs); s.onerror = () => { lame = null; fail(new Error('MP3 encoder failed to load')); };
  document.head.append(s);
});
function toMp3(left, right, sampleRate) {
  const pcm = (ch) => { const out = new Int16Array(ch.length); for (let i = 0; i < ch.length; i++) out[i] = Math.max(-1, Math.min(1, ch[i])) * 32767; return out; };
  const l = pcm(left), r = pcm(right), enc = new window.lamejs.Mp3Encoder(2, sampleRate, 192), parts = [];
  for (let i = 0; i < l.length; i += 1152) parts.push(enc.encodeBuffer(l.subarray(i, i + 1152), r.subarray(i, i + 1152)));
  parts.push(enc.flush());
  return new Blob(parts, { type: 'audio/mpeg' });
}

if (inArtifact) $('#export .lbl').textContent = 'Export MP3';
$('#export').addEventListener('click', async () => {
  const { left, right, sampleRate } = renderSong(playable(), { sampleRate: 44100 });
  if (inArtifact) {
    try {
      const downloads = await window.claude.use('downloads');
      if (!downloads) return toast('Saving files is not available here');
      await loadLame();
      await downloads.save({ filename: `${fileBase()}.mp3`, data: toMp3(left, right, sampleRate) });
      toast('MP3 exported');
    } catch (e) { if (e?.code !== 'declined') toast(e?.message || 'Export failed'); }
    return;
  }
  const url = URL.createObjectURL(new Blob([toWav(left, right, sampleRate)], { type: 'audio/wav' }));
  const a = h('a', { href: url, download: `${fileBase()}.wav` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('WAV exported');
});

const b64 = {
  encode: (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  decode: (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))),
};
// Share links: the song as JSON, minus anything that matches the defaults (a built-in sound's
// equation, zero effects), deflated and base64url-encoded into the hash (#z=). Old #s= links
// (plain base64 JSON) still open.
const TRACK_DEFAULTS = { rate: 4, pan: 0, lp: 0, hp: 0, echo: 0, echoTime: 0.75, mute: false, solo: false };
function slim(s) {
  return { ...s, tracks: s.tracks.map((t) => {
    const out = {};
    for (const [k, v] of Object.entries(t)) {
      if (v === undefined || k.startsWith('_') || TRACK_DEFAULTS[k] === v) continue;
      if (k === 'equation' && v === byId[t.instrument]?.equation) continue;
      if (k === 'ranges' && !Object.keys(v).length) continue;
      out[k] = v;
    }
    return out;
  }) };
}
function unslim(s) {
  for (const t of Array.isArray(s?.tracks) ? s.tracks : []) {
    if (t && t.equation == null && Object.hasOwn(byId, t.instrument)) t.equation = byId[t.instrument].equation;
  }
  return s;
}
const pipeBytes = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const toB64url = (bytes) => { let bin = ''; for (const x of bytes) bin += String.fromCharCode(x); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const fromB64url = (str) => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function shareHash(s) {
  const json = JSON.stringify(slim(s));
  if (typeof CompressionStream === 'undefined') return `#s=${b64.encode(json)}`;
  return `#z=${toB64url(await pipeBytes(new TextEncoder().encode(json), new CompressionStream('deflate-raw')))}`;
}
async function songFromHash(hash) {
  if (hash.startsWith('#s=')) return unslim(JSON.parse(b64.decode(hash.slice(3))));
  if (hash.startsWith('#z=')) return unslim(JSON.parse(new TextDecoder().decode(await pipeBytes(fromB64url(hash.slice(3)), new DecompressionStream('deflate-raw')))));
  return null;
}

$('#share').addEventListener('click', async () => {
  // From an artifact, share links point at the public site, which can read a song in its hash.
  const url = `${inArtifact ? SITE_URL : location.origin + location.pathname}${await shareHash(song)}`;
  if (!inArtifact) history.replaceState(null, '', url);
  // Phones get the native share sheet (Messages, WhatsApp, ...); everyone else gets the clipboard.
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: `${song.title} · equalizer`, text: 'A beat made from math equations', url }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('Link copied: anyone can open your beat'); }
  catch { inArtifact ? toast("Couldn't copy the link") : window.prompt('Copy this link to share your beat:', url); }
});

// "?" replays the tour; first-time visitors get it once the beat has started.
$('#help-btn').addEventListener('click', () => startTour());
const firstTour = () => { if (!tourSeen()) setTimeout(startTour, 600); };
// If the browser still hasn't let audio start shortly after the tap, offer a button that can.
// Older iPhones also mute web audio with the silent switch, so say so there.
function soundCheck() {
  setTimeout(() => {
    if (player.ctx?.state === 'running') {
      if (/iPhone|iPad/.test(navigator.userAgent) && !navigator.audioSession) toast('No sound? Turn off silent mode on your iPhone.');
      return;
    }
    toast("Sound didn't start", { label: 'Sound on', run: () => { unlockAudio(); player.ctx?.resume(); if (!player.playing) play(); } });
  }, 1500);
}

function load(s) {
  song = sanitize(s);
  selected = 0;
  viewBar = 0;
  follow = true;
  picked = null;
  $('#bpm').value = String(song.bpm);
  $('#bars').value = String(song.bars);
  paintMeter();
  buildGrid();
  $('#inspector').textContent = '';
  buildInspector();
  showSelected();
  triggerCache = null;   // the record and the playhead must read this song's hits, not the last one's
  did('load');
}


// --- The deck: a channel strip per sound, and pads you hold for live effects ----------

const FADER_MAX = 2.5;                                          // same range as a track's gain
const toFader = (g) => Math.sqrt(Math.max(0, g) / FADER_MAX);   // square law: finer near normal levels
const fromFader = (x) => +(FADER_MAX * x * x).toFixed(3);
let channels = [];

function buildMixer() {
  const box = $('#mixer');
  box.textContent = '';
  channels = song.tracks.map((t, i) => {
    const pct = () => `${Math.round((t.gain ?? 0.7) * 100)}%`;
    const fill = h('i', { class: 'ch-meter' });
    const fader = h('div', { class: 'ch-fader', role: 'slider', tabindex: '0', 'aria-label': `${t.name} volume`,
      'aria-valuemin': '0', 'aria-valuemax': String(FADER_MAX * 100), title: 'Drag up or down. Double-click resets.' },
      h('span', { class: 'ch-slot' }), fill, h('span', { class: 'ch-thumb' }));
    const paint = () => {
      fader.style.setProperty('--x', toFader(t.gain ?? 0.7).toFixed(3));
      fader.setAttribute('aria-valuenow', String(Math.round((t.gain ?? 0.7) * 100)));
      fader.setAttribute('aria-valuetext', pct());
      fader.dataset.v = pct();
    };
    const setX = (x) => { t.gain = fromFader(Math.min(1, Math.max(0, x))); paint(); changed(); };
    const fromY = (e) => { const r = fader.getBoundingClientRect(); setX(1 - (e.clientY - r.top - 9) / Math.max(1, r.height - 18)); };
    fader.addEventListener('pointerdown', (e) => { fader.setPointerCapture(e.pointerId); fader.classList.add('drag'); fromY(e); });
    fader.addEventListener('pointermove', (e) => { if (fader.hasPointerCapture(e.pointerId)) fromY(e); });
    const end = () => fader.classList.remove('drag');
    fader.addEventListener('pointerup', end);
    fader.addEventListener('lostpointercapture', end);
    fader.addEventListener('dblclick', () => { t.gain = byId[t.instrument]?.gain ?? 0.7; paint(); changed(); });
    fader.addEventListener('keydown', (e) => {
      const step = { ArrowUp: 0.04, ArrowRight: 0.04, ArrowDown: -0.04, ArrowLeft: -0.04, PageUp: 0.15, PageDown: -0.15 }[e.key];
      if (step) { e.preventDefault(); setX(toFader(t.gain ?? 0.7) + step); }
      if (e.key === 'Home') { e.preventDefault(); setX(0); }
      if (e.key === 'End') { e.preventDefault(); setX(1); }
    });
    paint();
    const m = h('button', { class: 'ch-m', text: 'M', title: 'Mute', onclick: () => {
      t.mute = !t.mute;
      const r = rows[i];
      r?.paintMute(); r?.el.classList.toggle('muted', t.mute); r?.label.classList.toggle('muted', t.mute);
      paintChannels(); changed({ now: true });
    } });
    const s = h('button', { class: 'ch-s', text: 'S', title: 'Solo: hear only this', onclick: () => {
      t.solo = !t.solo;
      paintSilenced(); paintChannels();
      if (selected === i) keepScroll(buildInspector);
      changed({ now: true });
    } });
    const name = h('button', { class: 'ch-name', text: t.name, title: `Open ${t.name}`, onclick: () => select(i) });
    const el = h('div', { class: 'ch', 'data-kind': kindOf(t) }, name, fader, h('div', { class: 'ch-ms' }, m, s));
    box.append(el);
    return { el, fill, m, s, track: t, level: 0 };
  });
  paintChannels();
}

function keepScroll(fn) {
  const box = $('#inspector'), top = box.scrollTop;
  fn();
  box.scrollTop = top;
}

function paintChannels() {
  const soloing = song.tracks.some((t) => t.solo);
  channels.forEach((c, i) => {
    const t = c.track;
    c.el.classList.toggle('selected', i === selected);
    c.el.classList.toggle('silenced', !!t.mute || (soloing && !t.solo));
    c.m.classList.toggle('on', !!t.mute); c.m.setAttribute('aria-pressed', String(!!t.mute));
    c.s.classList.toggle('on', !!t.solo); c.s.setAttribute('aria-pressed', String(!!t.solo));
    c.m.setAttribute('aria-label', `Mute ${t.name}`); c.s.setAttribute('aria-label', `Solo ${t.name}`);
  });
}

/** Level meters from each sound's own rendered stem at the playhead; the drums also pulse the circle. */
let pulse = 0;
function paintMeters(pos) {
  const stems = player.stems, rate = player.ctx?.sampleRate ?? 44100;
  const soloing = song.tracks.some((t) => t.solo);
  let beat = 0;
  channels.forEach((c, i) => {
    const t = c.track;
    const buf = pos != null && stems?.[stemIndex[i]];
    let lvl = 0;
    if (buf && buf.length && !t.mute && (!soloing || t.solo)) {
      const at = Math.floor(pos * rate);
      let sum = 0;
      for (let k = 0; k < 512; k++) { const v = buf[(at + k) % buf.length] || 0; sum += v * v; }
      lvl = Math.min(1, Math.max(0, (20 * Math.log10(Math.sqrt(sum / 512) + 1e-6) + 40) / 40));
    }
    c.level = Math.max(lvl, c.level - 0.035);
    c.fill.style.setProperty('--lvl', c.level.toFixed(3));
    if (kindOf(t) === 'drums') beat = Math.max(beat, lvl);
  });
  pulse = still.matches ? 0 : Math.max(beat * beat, pulse * 0.88);
  $('#orbit').style.setProperty('--pulse', pulse.toFixed(3));
}



// --- Start ---------------------------------------------------------------------------

function showShared() {
  if (![...songPick.options].some((o) => o.value === 'shared')) songPick.add(new Option('Shared beat', 'shared'));
  songPick.value = 'shared';
}
let initial = null;
try { initial = await songFromHash(location.hash); if (initial) showShared(); }
catch { toast("That share link couldn't be read"); }
// Pasting a share link into a tab that already has the studio open only changes the hash.
window.addEventListener('hashchange', async () => {
  try {
    const shared = await songFromHash(location.hash);
    if (!shared) return;
    load(shared);
    showShared();
    changed({ now: true });
  } catch { toast("That share link couldn't be read"); }
});
// Start where you make things: your own beat (a fresh kit on a first visit), unless a link brought one.
// Start where you left off; on a first visit, on Fibonacci Funk.
if (!initial) {
  let last = null;
  try { last = JSON.parse(localStorage.getItem(LAST_KEY)); } catch {}
  const pickable = last?.song && [...songPick.options].some((o) => o.value === last.pick);
  if (pickable) { load(last.song); songPick.value = last.pick; }
  else { load(structuredClone(SONGS.fib)); songPick.value = 'fib'; }
  lastPick = songPick.value;
  let started = false;
  try { started = !!localStorage.getItem('eq-started'); } catch {}
  if (!last && !tourSeen() && !started) startChooser(); else firstTour();
} else load(initial);

/** A first visit asks how to begin: change a finished song, or an empty beat and your own first sound. */
function startChooser() {
  const close = (el) => { try { localStorage.setItem('eq-started', '1'); } catch {} el.classList.add('leaving'); setTimeout(() => el.remove(), 260); };
  const root = h('div', { class: 'start', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'start-title' },
    h('div', { class: 'start__box' },
      h('p', { class: 'start__kicker', text: 'equalizer · beats from math' }),
      h('h1', { id: 'start-title', text: 'How do you want to start?' }),
      h('div', { class: 'start__picks' },
        h('button', { class: 'start__pick', type: 'button', onclick: () => {
          close(root); window.track?.('start: remix');
          select(0); firstTour();
        } }, h('span', { class: 'start__ico', text: '▶' }), h('b', { text: 'Remix a song' }),
          h('small', { text: `Start from ${song.title}. Hear it, then change the beat, the notes and the math.` })),
        h('button', { class: 'start__pick', type: 'button', onclick: () => {
          close(root); window.track?.('start: scratch');
          songPick.value = 'mine'; lastPick = 'mine';
          load(storedMine() ?? structuredClone(STARTER));
          changed({ now: true });
          try { localStorage.setItem('eq-tour', 'done'); } catch {} // the guide walks through a finished song
          newSound();
          toast('Write your first sound on the left, or tap squares in the beat to add hits.');
        } }, h('span', { class: 'start__ico', text: '✎' }), h('b', { text: 'Start from scratch' }),
          h('small', { text: 'An empty beat. Write your first sound as an equation, hear it, and add it.' }))),
      h('p', { class: 'start__foot', text: 'You can switch any time from the song menu at the top.' })));
  document.body.append(root);
  root.querySelector('.start__pick').focus();
}
requestAnimationFrame(frame);

// The sticky side panels sit just under the top bar, however many rows it wraps to.
new ResizeObserver(([e]) => document.documentElement.style.setProperty('--console-h', `${Math.round(e.target.getBoundingClientRect().height)}px`)).observe($('.topbar'));

// On the website the feed lives in Supabase; inside a Claude artifact, which can't reach it,
// it lives in the artifact's own shared database.
const feedDeps = {
  h, toast, slim,
  getSong: () => song,
  loadBeat(shared, beat) {
    load({ ...unslim(structuredClone(shared)), title: beat.title });
    let opt = [...songPick.options].find((o) => o.value === 'feed');
    if (!opt) songPick.add(opt = new Option('', 'feed'));
    opt.text = `Feed: ${beat.title}`;
    songPick.value = 'feed';
    changed({ now: true });
    if (!player.playing) play();
    toast(`Playing "${beat.title}" by ${beat.author}`);
  },
};
// The feed is a drawer: the Feed button opens it, a beat, the scrim, ✕ or Esc closes it.
const feedScrim = document.body.appendChild(h('div', { class: 'feed-scrim' }));
document.body.append($('#feed')); // out of the page flow, so nothing stacks over it
function feedDrawer(open) {
  document.body.classList.toggle('feed-open-now', open);
  $('#feed-toggle').setAttribute('aria-expanded', String(open));
  if (open) { window.track?.('feed opened'); $('#feed-close').focus(); }
}
$('#feed-toggle').addEventListener('click', () => feedDrawer(!document.body.classList.contains('feed-open-now')));
$('#feed-close').addEventListener('click', () => { feedDrawer(false); $('#feed-toggle').focus(); });
feedScrim.addEventListener('click', () => feedDrawer(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('feed-open-now') && !$('#post-dialog').open) feedDrawer(false); });
const loadBeatInPage = feedDeps.loadBeat;
feedDeps.loadBeat = (...args) => { feedDrawer(false); loadBeatInPage(...args); };
if (inArtifact) import('./feed-artifact.js').then((m) => m.initArtifactFeed(feedDeps)).catch(() => { $('#feed').style.display = 'none'; $('#feed-toggle').hidden = true; });
else initFeed(feedDeps);

// --- Simple first: controls appear the first time they're needed ---------------------
// A first visit shows the circle, play and the pads. Tapping a ring opens the sound card;
// shaping a sound (or a few more taps) brings in the mixer; "Write your own sound" opens the
// equation box. "All controls" shows everything at once. What you've seen stays on next visit.
const UI_KEY = 'eq-ui';
const PARTS = ['card', 'mixer', 'math'];
const shown = new Set((() => { try { return JSON.parse(localStorage.getItem(UI_KEY)) ?? []; } catch { return []; } })());
let stepTaps = 0;
const saveUI = () => { try { localStorage.setItem(UI_KEY, JSON.stringify([...shown])); } catch {} };
function paintUI() {
  const full = shown.has('all');
  document.body.classList.toggle('ui-simple', !full);
  for (const p of PARTS) document.body.classList.toggle(`show-${p}`, full || shown.has(p) || p !== 'mixer');
  const hint = $('#hint');
  hint.textContent = full ? "Tap a square to add a hit. Tap a sound's name to open it in the studio."
    : !shown.has('card') ? "Tap a square to add a hit. The loop plays left to right."
    : !shown.has('mixer') ? "Tap a sound's name to open it in the studio, then drag its sliders."
    : 'Write a sound in the studio and add it, or press Done · Listen to hear it as a record.';
}
function reveal(part) {
  if (shown.has('all') || shown.has(part)) return;
  shown.add(part);
  if (PARTS.every((p) => shown.has(p))) shown.add('all');
  saveUI();
  paintUI();
  const el = $({ card: '#inspector', mixer: '#mixer', math: '#mathbar' }[part]);
  el?.classList.add('appear');
  setTimeout(() => el?.classList.remove('appear'), 800);
}
$('#studio-back').addEventListener('click', () => { if (song.tracks[selected]) select(selected); });
$('#my-ready').addEventListener('click', openAdd);
document.addEventListener('eq:step', () => { if (++stepTaps >= 3) reveal('mixer'); });
document.addEventListener('eq:shape', () => reveal('mixer'));
paintUI();

// --- Listen mode: the finished record ------------------------------------------------------
// The page opens on the song as a CD. Its grooves are the real score: one ring per sound, a mark
// at the moment of every hit. While it plays the disc turns once per loop under a laser at the
// top, so each mark reaches the laser exactly when you hear it, and lights up and throws sparks.
// "Remix this song" flies the disc into the circle editor; "Done · Listen" brings it back.
const APP_NAME = 'equalizer';
const KIND_COLORS = { drums: '#ff3cac', bass: '#ffb020', keys: '#00e5ff', pads: '#9d7bff', fx: '#b6ff3c' };

const listen = (() => {
  const svgNS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs) => { const el = document.createElementNS(svgNS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  const grooves = mk('svg', { class: 'cd__grooves', viewBox: '0 0 1000 1000', 'aria-hidden': 'true' });
  const spin = h('span', { class: 'cd__spin' }, h('span', { class: 'cd__shine' }), grooves);
  const labelTitle = h('i');
  const say = h('small');
  const label = h('button', { class: 'cd__label', type: 'button' },
    h('span', { class: 'cd__top' }, h('b', { text: APP_NAME }), labelTitle), h('span', { class: 'cd__hole' }), say);
  const sparks = h('canvas', { class: 'cd__sparks', 'aria-hidden': 'true' });
  const disc = h('div', { class: 'cd' }, spin, h('span', { class: 'cd__laser', 'aria-hidden': 'true' }), label);
  // The record player: a plinth, the platter the disc sits on, and a tone arm that swings on while it plays.
  const arm = mk('svg', { class: 'tonearm', viewBox: '0 0 120 460', 'aria-hidden': 'true' });
  arm.innerHTML = '<rect x="68" y="2" width="24" height="28" rx="5" fill="#3a3a4c"/>'
    + '<path d="M80 50 L80 300 L50 398" fill="none" stroke="#c9c9d6" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<path d="M36 390 L64 396 L58 442 L30 436 Z" fill="#e6e6f0"/><circle cx="44" cy="438" r="3" fill="var(--lime)"/>'
    + '<circle cx="80" cy="50" r="30" fill="#25252f" stroke="#3b3b4d" stroke-width="3"/><circle cx="80" cy="50" r="12" fill="#55556a"/>';
  const turntable = h('div', { class: 'turntable' },
    h('span', { class: 'tt-body', 'aria-hidden': 'true' }), h('span', { class: 'platter', 'aria-hidden': 'true' }), disc, arm,
    h('span', { class: 'tt-light', 'aria-hidden': 'true' }));
  const stage = h('div', { class: 'listen__stage' }, turntable, sparks);

  const title = h('h1', { class: 'listen__title' });
  const meta = h('p', { class: 'listen__meta' });
  const chips = h('div', { class: 'cd-chips', role: 'group', 'aria-label': 'Sounds on this record: tap to switch one on or off' });
  const ids = Object.keys(SONGS);
  const count = h('span', { class: 'cd-pick__n' });
  const playBtn = h('button', { class: 'listen__play', type: 'button' });
  const remixText = h('span', { text: 'Remix this song' });
  const remix = h('button', { class: 'listen__remix', type: 'button', onclick: () => edit() },
    h('span', { class: 'ico', 'aria-hidden': 'true', text: '◎' }), remixText);
  // From an example, one tap back to your own beat in the editor.
  const mineBtn = h('button', { class: 'listen__mine ghost', type: 'button', text: '✎ Make my own',
    onclick: () => { if (player.playing) stop(); songPick.value = 'mine'; songPick.dispatchEvent(new Event('change')); edit(); } });
  const root = h('div', { class: 'listen', role: 'region', 'aria-label': 'Now playing' },
    h('div', { class: 'listen__bg' }),
    h('header', { class: 'listen__bar' },
      h('div', { class: 'brand' }, (() => { const s = mk('svg', { viewBox: '0 0 48 24', 'aria-hidden': 'true' }); s.append(mk('path', { d: 'M2 12 Q8 0 14 12 T26 12 T38 12 T50 12' })); return s; })(), h('b', { text: APP_NAME })),
      h('span', { class: 'grow' }),
      h('button', { class: 'ghost', type: 'button', text: 'Share', onclick: () => $('#share').click() })),
    h('div', { class: 'listen__head' }, title, meta),
    stage, chips,
    h('div', { class: 'listen__controls' },
      h('button', { class: 'ghost round', type: 'button', 'aria-label': 'Previous record', text: '‹', onclick: () => step(-1) }),
      playBtn,
      h('button', { class: 'ghost round', type: 'button', 'aria-label': 'Next record', text: '›', onclick: () => step(1) }),
      remix, mineBtn),
    h('p', { class: 'listen__note' }, count, ' · tap a coloured ring to switch that sound on or off'));

  // --- The record: grooves from the song's real hit times -------------------------------
  let rings = [];            // { t, index, r, marks: [{ time, el }], g }
  let loopLen = 1;
  function paint() {
    title.textContent = song.title;
    labelTitle.textContent = song.title;
    const at = ids.indexOf(songPick.value);
    count.textContent = at < 0 ? song.title : `Example ${at + 1} of ${ids.length}`;
    const mine = songPick.value === 'mine';
    remixText.textContent = mine ? 'Keep editing' : 'Remix this song';
    mineBtn.hidden = mine;
    if (!triggerCache) computeTriggers();
    loopLen = songDuration(song);
    const live = song.tracks.map((t, index) => ({ t, index })).filter(({ t }) => !problem(t)).slice(0, 14);
    meta.textContent = `${live.length} sounds · ${song.bpm} bpm · every one of them a math equation`;
    grooves.textContent = '';
    chips.textContent = '';
    const outer = 472, inner = 222, pitch = Math.min(38, (outer - inner) / Math.max(1, live.length));
    const w = (pitch * 0.62).toFixed(1);
    rings = live.map(({ t, index }, i) => {
      const r = outer - pitch * (i + 0.5);
      const color = KIND_COLORS[kindOf(t)];
      const g = mk('g', { class: `cd__ring${t.mute ? ' off' : ''}`, style: `--c: ${color}` });
      g.append(mk('circle', { cx: 500, cy: 500, r, fill: 'none', stroke: color, 'stroke-opacity': '.12', 'stroke-width': w }));
      const trs = triggerCache?.[index] ?? [];
      const marks = trs.map((tr, k) => {
        // a mark lasts as long as the note does, but never runs into the next hit
        const next = k + 1 < trs.length ? trs[k + 1].time : trs[0].time + loopLen;
        const secs = Math.max(0.03, Math.min((tr.end ?? tr.time + 0.1) - tr.time, next - tr.time) * 0.78);
        const a0 = (tr.time / loopLen) * 2 * Math.PI;
        const a1 = a0 + Math.min((secs / loopLen) * 2 * Math.PI, 2 * Math.PI - 0.05);
        const pt = (a) => [500 + r * Math.sin(a), 500 - r * Math.cos(a)];
        const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
        const el = mk('path', { class: 'cd__mark', d: `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`,
          stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', fill: 'none' });
        g.append(el);
        return { time: tr.time, el };
      });
      const hit = mk('circle', { class: 'cd__hit', cx: 500, cy: 500, r, fill: 'none', stroke: 'transparent', 'stroke-width': pitch.toFixed(1) });
      hit.addEventListener('click', () => toggle(t));
      hit.addEventListener('pointerenter', () => hot(i));
      hit.addEventListener('pointerleave', () => hot(-1));
      g.append(hit);
      grooves.append(g);
      const chip = h('button', { class: `cd-chip${t.mute ? ' off' : ''}`, type: 'button', role: 'switch', 'aria-checked': String(!t.mute),
        style: `--c: ${color}`, text: t.name, title: `${t.name}: tap to switch ${t.mute ? 'on' : 'off'}`, onclick: () => { toggle(t); chips.children[i]?.focus(); } });
      chip.addEventListener('pointerenter', () => hot(i));
      chip.addEventListener('pointerleave', () => hot(-1));
      chips.append(chip);
      return { t, index, r, marks, g };
    });
    root.style.setProperty('--glow', KIND_COLORS[kindOf(live[0]?.t ?? {})] ?? '#00e5ff');
    paintPlay();
  }
  const toggle = (t) => { t.mute = !t.mute; buildGrid(); changed({ now: true }); paint(); };
  const hot = (i) => {
    rings.forEach((r, k) => r.g.classList.toggle('hot', k === i));
    [...chips.children].forEach((c, k) => c.classList.toggle('hot', k === i));
    paintPlay(rings[i]);
  };
  function paintPlay(ring) {
    const on = player.playing;
    playBtn.innerHTML = on ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>Pause'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"/></svg>Play';
    playBtn.setAttribute('aria-label', on ? 'Pause' : `Play ${song.title}`);
    label.setAttribute('aria-label', on ? 'Pause' : `Play ${song.title}`);
    say.textContent = ring ? `${ring.t.name}: ${ring.t.mute ? 'off' : 'on'}` : on ? '❚❚ pause' : '▶ play';
    root.classList.toggle('playing', on);
  }
  // Change records: the old one slides off, the new one drops on and plays from the top.
  let swapping = false;
  const step = async (d) => {
    if (swapping) return;
    swapping = true;
    const was = player.playing;
    if (was) stop();
    const still = reduce.matches;
    if (!still) await disc.animate([{}, { transform: `translateX(${-d * 30}%) rotate(${-d * 40}deg) scale(.82)`, opacity: 0 }],
      { duration: 220, easing: 'ease-in' }).finished.catch(() => {});
    const at = ids.indexOf(songPick.value);
    songPick.value = ids[((at < 0 ? 0 : at + d) % ids.length + ids.length) % ids.length];
    songPick.dispatchEvent(new Event('change'));
    lastPos = null; flying.length = 0; angle = 0;
    if (!still) disc.animate([{ transform: `translateX(${d * 30}%) rotate(${d * 40}deg) scale(.82)`, opacity: 0 }, {}],
      { duration: 320, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    swapping = false;
    if (was) await play();
  };
  const toggleplay = () => { unlockAudio(); (player.playing ? stop : play)(); };
  playBtn.addEventListener('click', toggleplay);
  label.addEventListener('click', toggleplay);

  // --- Each frame: turn the disc, light the marks that reach the laser, throw sparks ----
  let angle = 0, lastPos = null, lastNow = 0, open = false;
  const flying = [];
  function tick(now) {
    if (!open) return;
    const dt = Math.min(0.05, (now - (lastNow || now)) / 1000);
    lastNow = now;
    if (player.playing) {
      const pos = player.position % loopLen;
      angle = -(pos / loopLen) * 360;
      if (lastPos != null) {
        const wrapped = pos < lastPos;
        for (const ring of rings) {
          if (ring.t.mute) continue;
          for (const m of ring.marks) {
            const crossed = wrapped ? (m.time > lastPos || m.time <= pos) : (m.time > lastPos && m.time <= pos);
            if (crossed) strike(ring, m);
          }
        }
      }
      lastPos = pos;
    } else {
      lastPos = null;
      if (!reduce.matches) angle -= dt * 7;
    }
    spin.style.transform = `rotate(${angle.toFixed(2)}deg)`;
    root.style.setProperty('--pulse', pulse.toFixed(3));
    drawSparks(dt);
  }
  function strike(ring, m) {
    m.el.animate([{ opacity: 1, strokeWidth: ring.g.firstChild.getAttribute('stroke-width') * 1.7 }, {}], { duration: 420, easing: 'ease-out' });
    if (reduce.matches) return;
    const color = getComputedStyle(ring.g).getPropertyValue('--c').trim();
    const box = disc.getBoundingClientRect(), sbox = sparks.getBoundingClientRect();
    const k = box.width / 1000;
    const x = box.left - sbox.left + box.width / 2, y = box.top - sbox.top + box.height / 2 - ring.r * k;
    for (let n = 0; n < 7; n++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
      const v = 60 + Math.random() * 160;
      flying.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color, size: 1.5 + Math.random() * 2.5 });
    }
    if (flying.length > 400) flying.splice(0, flying.length - 400);
  }
  function drawSparks(dt) {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(sparks.clientWidth * dpr), hh = Math.round(sparks.clientHeight * dpr);
    if (sparks.width !== w || sparks.height !== hh) { sparks.width = w; sparks.height = hh; }
    const g = sparks.getContext('2d');
    g.clearRect(0, 0, w, hh);
    if (!flying.length) return;
    g.globalCompositeOperation = 'lighter';
    for (let i = flying.length - 1; i >= 0; i--) {
      const p = flying[i];
      p.life -= dt * 1.6;
      if (p.life <= 0) { flying.splice(i, 1); continue; }
      p.vy += 220 * dt;            // a little gravity
      p.x += p.vx * dt; p.y += p.vy * dt;
      g.globalAlpha = Math.max(0, p.life);
      const r = p.size * dpr * p.life;
      g.fillStyle = p.color;
      g.globalAlpha = Math.max(0, p.life) * 0.25;
      g.beginPath(); g.arc(p.x * dpr, p.y * dpr, r * 3, 0, Math.PI * 2); g.fill();   // the glow, without blur
      g.globalAlpha = Math.max(0, p.life);
      g.beginPath(); g.arc(p.x * dpr, p.y * dpr, r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }

  // --- Moving between the record and the editor ------------------------------------------
  const discFly = (to, from, reverse) => {
    const size = Math.min(to.width, to.height) * 0.9;
    const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const there = `translate(${dx}px, ${dy}px) scale(${size / from.width})`;
    const frames = reverse ? [
      { transform: there, opacity: 0 },
      { transform: there, opacity: 0.9, offset: 0.2 },
      { transform: 'translate(0, 0) scale(1.04)', opacity: 1, offset: 0.82 },
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    ] : [
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: 'translate(0, 0) scale(1.04)', opacity: 1, offset: 0.18 },
      { transform: there, opacity: 0.9, offset: 0.8 },
      { transform: there, opacity: 0 },
    ];
    return disc.animate(frames, { duration: 1100, easing: 'cubic-bezier(.6, 0, .25, 1)', fill: 'both' });
  };
  let entered = false;
  function edit() {
    if (!open) return;
    open = false;
    document.documentElement.classList.remove('listening');
    const orbit = $('#orbit');
    const finish = () => {
      root.hidden = true;
      root.classList.remove('leaving');
      disc.getAnimations().forEach((a) => a.cancel());
      if (!entered) { entered = true; firstTour(); }
    };
    if (reduce.matches) { finish(); return; }
    root.classList.add('leaving');
    orbit.classList.add('arriving');
    discFly(orbit.getBoundingClientRect(), disc.getBoundingClientRect(), false);
    setTimeout(() => orbit.classList.remove('arriving'), 1500);
    setTimeout(finish, 1150);
  }
  function show() {
    if (open) return;
    open = true;
    paint();
    root.hidden = false;
    document.documentElement.classList.add('listening');
    requestAnimationFrame(frameLoop);
    if (reduce.matches) return;
    root.classList.add('coming');
    pressRecord().then(() => root.classList.remove('coming'));
  }
  // "Done": the grid spins and rounds itself into a disc, which drops onto the turntable.
  function pressRecord() {
    const orbit = $('#orbit');
    const from = orbit.getBoundingClientRect(), to = disc.getBoundingClientRect();
    const ghost = orbit.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    ghost.classList.add('morph-ghost');
    Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    document.body.append(ghost);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const sx = to.width / from.width, sy = to.height / from.height;
    const morph = ghost.animate([
      { transform: 'none', borderRadius: '14px', opacity: 1 },
      { transform: `translate(${dx * 0.35}px, ${dy * 0.35}px) scale(${(1 + sx) / 2}, ${(1 + sy) / 2}) rotate(-120deg)`, borderRadius: '50%', opacity: 1, offset: 0.45 },
      { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy}) rotate(-360deg)`, borderRadius: '50%', opacity: 0.9, offset: 0.85 },
      { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy}) rotate(-400deg)`, borderRadius: '50%', opacity: 0 },
    ], { duration: 1100, easing: 'cubic-bezier(.55, 0, .25, 1)', fill: 'both' });
    const drop = disc.animate([
      { opacity: 0, transform: 'translateY(-18px) scale(1.06)' },
      { opacity: 0, transform: 'translateY(-18px) scale(1.06)', offset: 0.72 },
      { opacity: 1, transform: 'translateY(0) scale(1)', offset: 0.9 },
      { opacity: 1, transform: 'translateY(0) scale(1)' },
    ], { duration: 1250, easing: 'cubic-bezier(.3, 1.4, .5, 1)' });
    return Promise.allSettled([morph.finished, drop.finished]).then(() => { ghost.remove(); drop.cancel(); });
  }
  const frameLoop = (now) => { if (!open) return; tick(now); requestAnimationFrame(frameLoop); };

  document.addEventListener('keydown', (e) => {
    if (!open || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1); }
    if (e.key === 'Escape' && !document.querySelector('.tour')) { e.preventDefault(); edit(); }
  });
  // A new song (picked here, from the feed, or a share link) redraws the record.
  document.addEventListener('eq:load', () => open && paint());
  document.addEventListener('eq:play', () => paintPlay());
  document.addEventListener('eq:stop', () => paintPlay());

  // The page starts in the editor; the record is where a finished beat (or an example) plays.
  root.hidden = true;
  document.body.append(root);
  return { show, edit, paint, get open() { return open; } };
})();
$('#listen-btn').addEventListener('click', () => listen.show());

