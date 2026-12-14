// Built-in equations ("instruments") and example songs.
// Each param is { value, min, max } so an app can draw it as a knob.

const P = (value, min, max) => ({ value, min, max });

export const INSTRUMENTS = [
  // --- Drums ---
  {
    id: 'kick', name: 'Kick · sine drop', kind: 'drums',
    equation: 'sin(TAU * (base*tau + punch*(1 - exp(-tau*sweep))/sweep)) * exp(-tau*decay)',
    params: { base: P(48, 30, 100), punch: P(160, 0, 500), sweep: P(28, 5, 100), decay: P(7, 2, 25) },
    pattern: 'x...x...x...x...', gain: 0.95,
  },
  {
    id: 'kick808', name: 'Kick · 808 boom', kind: 'drums',
    equation: 'tanh(drive * sin(TAU * (base*tau + punch*(1 - exp(-tau*sweep))/sweep))) * exp(-tau*decay)',
    params: { base: P(42, 25, 80), punch: P(90, 0, 300), sweep: P(20, 5, 60), decay: P(2.5, 0.5, 10), drive: P(2, 1, 8) },
    pattern: 'x.........x.....', gain: 0.9,
  },
  {
    id: 'snare', name: 'Snare · tone + noise', kind: 'drums',
    equation: '(tone * sin(TAU*body*tau) * exp(-tau*20) + (1 - tone) * noise()) * exp(-tau*decay)',
    params: { tone: P(0.35, 0, 1), body: P(185, 100, 400), decay: P(16, 5, 40) },
    pattern: '....x.......x...', hp: 180, gain: 0.7,
  },
  {
    id: 'clap', name: 'Clap · three hands', kind: 'drums',
    equation: 'noise() * (exp(-tau*decay) + 0.8*exp(-abs(tau - gap)*400) + 0.6*exp(-abs(tau - 2*gap)*400))',
    params: { decay: P(18, 6, 40), gap: P(0.011, 0.004, 0.03) },
    pattern: '....x.......x...', hp: 900, gain: 0.55,
  },
  {
    id: 'hat', name: 'Hat · six squares', kind: 'drums',
    equation: '((sqr(tau*317*tune) + sqr(tau*465*tune) + sqr(tau*820*tune) + sqr(tau*1150*tune) + sqr(tau*1600*tune) + sqr(tau*2200*tune))/6 * metal + noise() * (1 - metal)) * exp(-tau*decay)',
    params: { tune: P(1, 0.5, 2), metal: P(0.6, 0, 1), decay: P(55, 8, 150) },
    pattern: '..x...x...x...x.', hp: 6000, gain: 0.45,
  },
  {
    id: 'shaker', name: 'Shaker · swung noise', kind: 'drums',
    equation: 'noise() * ad(tau, attack, decay) * (0.6 + 0.4*sin(TAU*beat*2))',
    params: { attack: P(0.012, 0.001, 0.05), decay: P(40, 10, 120) },
    pattern: 'xxxxxxxxxxxxxxxx', hp: 5000, gain: 0.3,
  },
  {
    id: 'tom', name: 'Tom · pitched drop', kind: 'drums',
    equation: 'sin(TAU * (pitch*tau + pitch*(1 - exp(-tau*12))/12)) * exp(-tau*decay)',
    params: { pitch: P(120, 60, 300), decay: P(9, 3, 25) },
    pattern: '..............x.', gain: 0.6,
  },
  {
    id: 'rim', name: 'Rim · knock', kind: 'drums',
    equation: 'sin(TAU*pitch*tau) * exp(-tau*decay) + noise() * exp(-tau*300) * 0.3',
    params: { pitch: P(820, 300, 2000), decay: P(45, 15, 120) },
    pattern: '...x.....x....x.', gain: 0.4,
  },

  // --- Bass ---
  {
    id: 'sub', name: 'Bass · pure sub', kind: 'bass',
    equation: 'sin(TAU*f*tau) * ad(tau, 0.005, decay)',
    params: { decay: P(2, 0.2, 8) },
    pattern: 'C2 . . . . . . . A1 . . . . . . . F1 . . . . . . . G1 . . . . . . .', gain: 0.8,
  },
  {
    id: 'sawbass', name: 'Bass · saw + sub', kind: 'bass',
    equation: '(saw(f*tau) * 0.7 + sin(TAU*f/2*tau) * sub) * ad(tau, 0.004, decay)',
    params: { sub: P(0.6, 0, 1), decay: P(3, 0.5, 12) },
    pattern: '. . C2 . . . C2 . . . C2 . . . C2 .', lp: 520, gain: 0.7,
  },
  {
    id: 'fmbass', name: 'Bass · FM growl', kind: 'bass',
    equation: 'sin(TAU*f*tau + index*exp(-tau*fall)*sin(TAU*f*ratio*tau)) * ad(tau, 0.003, decay)',
    params: { index: P(3, 0, 10), ratio: P(1, 0.5, 4), fall: P(6, 0, 30), decay: P(3, 0.5, 12) },
    pattern: 'C2 . C2 . . . C2 . Eb2 . . . F2 . G2 .', lp: 1400, gain: 0.6,
  },
  {
    id: 'wobble', name: 'Bass · wobble', kind: 'bass',
    equation: 'saw(f*tau) * (0.55 + 0.45*sin(TAU*rate*beat))',
    params: { rate: P(2, 0.25, 8) },
    pattern: 'C2 . . . . . . . . . . . . . . . Eb2 . . . . . . . . . . . G1 . . .', lp: 800, gain: 0.55,
  },

  {
    id: 'sub808', name: 'Bass · 808 sub', kind: 'bass',
    // tanh saturation adds harmonics, so the sub is heard on phone speakers too
    equation: '(tanh(sat*sin(TAU*f*tau)) + 0.45*tanh(sat*sin(TAU*2*f*tau))) * ad(tau, 0.006, decay)',
    params: { sat: P(8, 1, 16), decay: P(0.9, 0.2, 4) },
    pattern: 'A1 . . . . . . . . . A1 . . . . . F1 . . . . . . . . . F1 . . . . .', len: 1.4, lp: 2400, gain: 0.4,
  },

  // --- Keys and leads ---
  {
    // A struck string. Five partials, each a little sharp of a whole multiple (string stiffness);
    // the upper ones are bright when the hammer lands and fade fast, so the note mellows as it rings.
    // Two decays, like a real piano: a quick drop after the strike, then a quiet tail. High notes
    // (f above middle C) die sooner. A short felt thump and a breath of noise for the hammer.
    id: 'piano', name: 'Piano · hammered strings', kind: 'keys',
    equation: '(sin(TAU*f*tau) + bright*(0.5*sin(TAU*2.001*f*tau)*exp(-tau*5) + 0.3*sin(TAU*3.004*f*tau)*exp(-tau*9) + 0.18*sin(TAU*4.008*f*tau)*exp(-tau*14) + 0.1*sin(TAU*5.014*f*tau)*exp(-tau*20))) / (1 + bright) * (0.9*exp(-tau*decay*7*sqrt(f/262)) + 0.35*exp(-tau*decay*0.8*sqrt(f/262))) + hammer*(0.6*noise()*exp(-tau*150) + sin(TAU*80*tau)*exp(-tau*45))',
    params: { bright: P(0.8, 0, 2), decay: P(1.2, 0.3, 6), hammer: P(0.08, 0, 0.6) },
    pattern: 'C4+E4+G4 . . . . . . . A3+C4+E4 . . . . . . . F3+A3+C4 . . . . . . . G3+B3+D4 . . . . . . .', gain: 0.6,
  },
  {
    id: 'pluck', name: 'Keys · harmonic pluck', kind: 'keys',
    equation: '(sin(TAU*f*tau) + bright*sin(TAU*2*f*tau) + bright^2*sin(TAU*3*f*tau)) / (1 + bright + bright^2) * exp(-tau*decay)',
    params: { bright: P(0.35, 0, 1), decay: P(9, 2, 30) },
    pattern: 'C5 E5 G5 E5 C5 E5 G5 C6 A4 C5 E5 C5 A4 C5 E5 A5', gain: 0.55,
  },
  {
    id: 'lead', name: 'Lead · vibrato square', kind: 'keys',
    equation: 'sqr(f*tau + vib*sin(TAU*6*tau), width) * ad(tau, 0.01, decay)',
    params: { vib: P(0.15, 0, 1), width: P(0.5, 0.1, 0.9), decay: P(1.5, 0.2, 6) },
    pattern: 'C5 . . . E5 . G5 . A5 . . . G5 . E5 .', lp: 3000, gain: 0.35,
  },
  {
    id: 'chip', name: 'Lead · chiptune arp', kind: 'keys',
    equation: 'sqr(f*tau, duty) * exp(-tau*decay)',
    params: { duty: P(0.25, 0.1, 0.5), decay: P(6, 1, 30) },
    pattern: 'C5 E5 G5 C6 G5 E5 C5 E5 A4 C5 E5 A5 E5 C5 A4 C5', gain: 0.3,
  },
  {
    id: 'lofikeys', name: 'Keys · lo-fi tri', kind: 'keys',
    equation: 'tri(f*tau + wobble*sin(TAU*0.7*t)) * exp(-tau*decay)',
    params: { wobble: P(0.01, 0, 0.08), decay: P(1.2, 0.3, 5) },
    pattern: 'A3+C4+E4 . . . . . . . F3+A3+C4 . . . . . . .', rate: 2, lp: 2200, gain: 0.5,
  },

  {
    id: 'rhodes', name: 'Keys · electric piano', kind: 'keys',
    equation: '(sin(TAU*f*tau) + bright*(0.32*sin(TAU*2*f*tau)*exp(-tau*2.5) + 0.1*sin(TAU*3*f*tau)*exp(-tau*5))) * ad(tau, 0.012, decay) * (1 + trem*sin(TAU*4.5*t))',
    params: { bright: P(1, 0, 1), decay: P(0.9, 0.2, 4), trem: P(0.14, 0, 0.5) },
    pattern: 'A3+C4+E4+G4+B4 . . A3+C4+E4+G4+B4 . . . . F3+A3+C4+E4 . . F3+A3+C4+E4 . . . .', rate: 2, lp: 2600, echo: 0.18, gain: 0.5,
  },

  // --- Pads ---
  {
    id: 'supersaw', name: 'Pad · supersaw', kind: 'pads',
    equation: '(saw(f*tau*(1 - spread)) + saw(f*tau) + saw(f*tau*(1 + spread))) / 3 * min(1, tau/attack)',
    params: { spread: P(0.006, 0, 0.03), attack: P(0.4, 0.01, 2) },
    pattern: 'C4+E4+G4 A3+C4+E4 F3+A3+C4 G3+B3+D4', rate: 0.25, lp: 1800, gain: 0.45,
  },
  {
    id: 'choir', name: 'Pad · sine choir', kind: 'pads',
    equation: '(sin(TAU*f*tau) + 0.5*sin(TAU*2.003*f*tau) + 0.25*sin(TAU*3*f*tau)) / 1.75 * min(1, tau/attack) * (1 - depth + depth*sin(TAU*0.5*t))',
    params: { attack: P(0.6, 0.01, 3), depth: P(0.2, 0, 0.8) },
    pattern: 'C4+E4+G4 A3+C4+E4 F3+A3+C4 G3+B3+D4', rate: 0.25, gain: 0.5,
  },

  // --- FX ---
  {
    id: 'riser', name: 'FX · noise riser', kind: 'fx',
    equation: 'noise() * min(1, tau/rise)^3',
    params: { rise: P(1, 0.2, 4) },
    pattern: '', hp: 2000, len: 1, gain: 0.35,
  },
  {
    id: 'whoosh', name: 'FX · whoosh', kind: 'fx',
    equation: 'noise() * (tau < rise ? (tau/rise)^2 : exp(-(tau - rise)*12))',
    params: { rise: P(0.38, 0.05, 2) },
    pattern: '', lp: 2600, len: 0.8, gain: 0.5,
  },
  {
    id: 'pop', name: 'FX · bubble pop', kind: 'fx',
    equation: 'sin(TAU*(lo*tau + (hi - lo)*(1 - exp(-tau*k))/k)) * exp(-tau*decay)',
    params: { hi: P(1100, 200, 3000), lo: P(380, 50, 1500), k: P(45, 5, 120), decay: P(35, 5, 100) },
    pattern: '', len: 0.15, gain: 0.45,
  },
  {
    id: 'splat', name: 'FX · paint splat', kind: 'fx',
    equation: 'sin(TAU*(60*tau + 90*(1 - exp(-tau*30))/30)) * exp(-tau*9) * 0.8 + noise() * exp(-tau*14) * wet',
    params: { wet: P(0.5, 0, 1) },
    pattern: '', lp: 1800, len: 0.45, gain: 0.6,
  },
  {
    id: 'click', name: 'FX · key click', kind: 'fx',
    equation: 'noise() * exp(-tau*decay)',
    params: { decay: P(300, 50, 800) },
    pattern: '', hp: 1500, len: 0.03, gain: 0.35,
  },
  {
    id: 'crackle', name: 'FX · vinyl crackle', kind: 'fx',
    equation: 'noise() * exp(-tau*decay) * (0.3 + 0.7*r)',
    params: { decay: P(700, 200, 2000) },
    pattern: 'x...x.x..x...x..x..x...x.x....x.', hp: 1800, lp: 7000, len: 0.02, gain: 0.14,
  },
  {
    id: 'laser', name: 'FX · laser zap', kind: 'fx',
    equation: 'sqr(hi*tau - (hi - lo)*tau^2*speed/2, 0.5) * exp(-tau*decay)',
    params: { hi: P(1800, 300, 4000), lo: P(200, 50, 1000), speed: P(6, 1, 20), decay: P(10, 2, 40) },
    pattern: '', len: 0.3, gain: 0.25,
  },
];

export const byId = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, i]));

/** A track from an instrument, with optional overrides. Params become plain numbers. */
export function track(id, overrides = {}) {
  const inst = byId[id];
  const { params: pOver = {}, ...rest } = overrides;
  const params = {};
  for (const [k, v] of Object.entries(inst.params)) params[k] = pOver[k] ?? v.value;
  const { id: _id, name, kind, params: _p, ...defaults } = inst;
  return { name: name.split(' · ')[0], instrument: id, ...defaults, params, ...rest };
}

const CHORDS = {
  C: ['C4', 'E4', 'G4'], Am: ['A3', 'C4', 'E4'], F: ['F3', 'A3', 'C4'], G: ['G3', 'B3', 'D4'],
  Dm: ['D4', 'F4', 'A4'], Em: ['E3', 'G3', 'B3'],
};
const up = (n, oct) => n.replace(/(-?\d)$/, (d) => String(Number(d) + oct));

/** 16th-note arpeggio over chords, one chord per bar. */
export function arp(chords, octave = 1) {
  return chords.map((c) => {
    const [a, b, d] = CHORDS[c].map((n) => up(n, octave));
    return [a, b, d, b, a, b, d, up(a, 1), a, b, d, b, a, b, d, up(b, 1)].join(' ');
  }).join(' ');
}
export const chords = (list, octave = 0) => list.map((c) => CHORDS[c].map((n) => up(n, octave)).join('+')).join(' ');
export const roots = (list, octave = -2) => list.map((c) => up(CHORDS[c][0], octave)).join(' ');
/** One bar per chord, bass root on a rhythm like '. . x .' (x = root), repeated to 16 steps. */
export function bassline(list, rhythm, octave = -2) {
  const cells = rhythm.split(/\s+/);
  return list.map((c) => {
    const r = up(CHORDS[c][0], octave);
    return Array.from({ length: 16 }, (_, k) => (cells[k % cells.length] === 'x' ? r : '.')).join(' ');
  }).join(' ');
}

/** One bar per chord: `c` in the rhythm is where the chord is struck, `.` lets it ring. */
const comp = (voicings, rhythm) => voicings.map((v) => rhythm.split(/\s+/).map((k) => (k === 'c' ? v : k)).join(' ')).join(' ');
/** One bar per root: `r` in the rhythm is where the root is played. */
const line = (rootsList, rhythm) => rootsList.map((r) => rhythm.split(/\s+/).map((k) => (k === 'r' ? r : k)).join(' ')).join(' ');

export const SONGS = {
  // phi = (1 + sqrt(5)) / 2. A slow lo-fi piano over Fmaj7, Em7, Dm7, Cmaj9: each chord a step down.
  golden: {
    title: 'Golden Ratio', bpm: 86, bars: 4,
    tracks: [
      track('kick', { pattern: 'x.......x.x.....', params: { decay: 9, punch: 110 }, gain: 0.85 }),
      track('snare', { pattern: '....x.......x...', params: { tone: 0.5, decay: 12 }, lp: 5000, gain: 0.85 }),
      track('hat', { pattern: 'x.x.x.x.x.x.x.xx', params: { decay: 70 }, lp: 9000, gain: 0.2 }),
      track('sub', { name: 'Bass', pattern: line(['F2', 'E2', 'D2', 'C2'], 'r . . . . . . . . . r . . . . .'), params: { decay: 1.6 }, gain: 0.7 }),
      track('piano', { name: 'Chords', pattern: comp(['F3+C4+E4+A4', 'E3+B3+D4+G4', 'D3+A3+C4+F4', 'C3+G3+B3+D4+E4'], 'c . . . . . . . . . c . . . . .'),
        params: { bright: 0.6, decay: 1.2, hammer: 0.05 }, lp: 3800, pan: -0.12, gain: 0.63 }),
      track('piano', { name: 'Melody', pattern: [
        'A4 . . C5 . . E5 . . . D5 . C5 . . .', 'B4 . . . G4 . . . . . A4 . B4 . . .',
        'A4 . . F4 . . A4 . C5 . . . D5 . . .', 'E5 . . . D5 . C5 . . . . . G4 . . .'].join(' '),
        params: { bright: 0.9, decay: 1.8, hammer: 0.08 }, pan: 0.15, gain: 0.6 }),
      track('crackle', { name: 'Vinyl', gain: 0.5 }),
    ],
  },
  // 3.14... Piano house: ringing chords and a tune over a four-on-the-floor kick.
  piday: {
    title: 'Pi Day', bpm: 122, bars: 4,
    tracks: [
      track('kick', { pattern: 'x...x...x...x...', gain: 0.9 }),
      track('clap', { pattern: '....x.......x...', gain: 0.45 }),
      track('hat', { pattern: '..x...x...x...x.', params: { decay: 30 }, gain: 0.3 }),
      track('shaker', { gain: 0.15 }),
      track('sawbass', { name: 'Bass', pattern: bassline(['Am', 'F', 'C', 'G'], '. . x .'), lp: 600, gain: 0.55 }),
      track('piano', { name: 'Chords', pattern: comp(['A3+C4+E4+A4', 'A3+C4+F4+A4', 'G3+C4+E4+G4', 'G3+B3+D4+G4'], 'c . . . . . c . . . . . . . . .'),
        params: { bright: 0.8, decay: 1.3, hammer: 0.05 }, lp: 4000, pan: -0.12, gain: 0.6 }),
      track('piano', { name: 'Melody', pattern: [
        'E5 . . E5 . . D5 . C5 . . . . . . .', 'C5 . . C5 . . D5 . E5 . . . . . . .',
        'E5 . . E5 . . D5 . C5 . . . . . . .', 'B4 . . B4 . . C5 . D5 . . . . . . .'].join(' '),
        params: { bright: 1, decay: 1.8, hammer: 0.08 }, pan: 0.12, gain: 0.63 }),
      track('choir', { name: 'Pad', pattern: chords(['Am', 'F', 'C', 'G']), lp: 1600, gain: 0.18 }),
    ],
  },
  // e^(i*pi) + 1 = 0. A quiet piano: broken chords in the left hand, a falling tune in the right.
  euler: {
    title: "Euler's Rain", bpm: 72, bars: 4,
    tracks: [
      track('kick', { pattern: 'x.......x.......', params: { decay: 10, punch: 80 }, gain: 0.55 }),
      track('rim', { pattern: '....x.......x...', gain: 0.18 }),
      track('shaker', { pattern: '..x...x...x...x.', gain: 0.1 }),
      track('piano', { name: 'Left hand', rate: 2, pattern: [
        'C3 G3 E4 G3 C4 G3 E4 G3', 'B2 G3 D4 G3 B3 G3 D4 G3', 'A2 E3 C4 E3 A3 E3 C4 E3', 'F2 C3 A3 C3 F3 C3 A3 C3'].join(' '),
        params: { bright: 0.5, decay: 1.4, hammer: 0.04 }, lp: 3200, pan: -0.15, gain: 0.45 }),
      track('piano', { name: 'Right hand', rate: 1, pattern: 'E5 . D5 C5 D5 . . B4 C5 . B4 A4 A4 . G4 .',
        params: { bright: 0.8, decay: 1.5, hammer: 0.06 }, pan: 0.12, gain: 0.63 }),
      track('choir', { name: 'Air', pattern: chords(['C', 'G', 'Am', 'F']), lp: 1200, gain: 0.12 }),
    ],
  },
  // 2, 3, 5, 7, 11, 13: the hats roll on prime steps. Dark piano trap in C minor.
  prime: {
    title: 'Prime Time', bpm: 140, bars: 4,
    tracks: [
      track('kick808', { pattern: 'x.........x.....x.......x..x....', gain: 0.95 }),
      track('clap', { pattern: '........x.......', gain: 0.5 }),
      track('hat', { pattern: 'x.x.x.x.x.x.x.x.x.x.x.x.x.xxxxxx', params: { decay: 80 }, gain: 0.28 }),
      track('rim', { name: 'Primes', pattern: '..xx.x.x...x.x..', gain: 0.16 }),
      track('sub808', { name: '808', pattern: line(['C2', 'Ab1', 'Eb2', 'Bb1'], 'r . . . . . . . . . r . . . . .'), gain: 0.34 }),
      track('piano', { name: 'Chords', rate: 1, pattern: comp(['C4+Eb4+G4', 'C4+Eb4+Ab4', 'Bb3+Eb4+G4', 'Bb3+D4+F4'], 'c . . .'),
        params: { bright: 0.7, decay: 1.6, hammer: 0.05 }, lp: 3500, gain: 0.57 }),
      track('piano', { name: 'Melody', pattern: [
        'G5 . . Eb5 . . C5 . . . . . D5 . Eb5 .', 'C5 . . . . . Ab4 . . . C5 . Eb5 . . .',
        'G5 . . Eb5 . . Bb4 . . . . . C5 . Eb5 .', 'D5 . . . F5 . . . Eb5 . D5 . Bb4 . . .'].join(' '),
        params: { bright: 1.1, decay: 2, hammer: 0.08 }, gain: 0.54 }),
    ],
  },
  // 1, 1, 2, 3, 5, 8, 13: the cowbell-ish tom plays on Fibonacci steps. A two-chord funk vamp.
  fib: {
    title: 'Fibonacci Funk', bpm: 112, bars: 4,
    tracks: [
      track('kick', { pattern: 'x......x..x.....', params: { decay: 8 }, gain: 0.9 }),
      track('snare', { pattern: '....x.......x...', params: { tone: 0.3, decay: 18 }, gain: 0.8 }),
      track('hat', { pattern: 'xxxxxxxxxxxxxxxx', params: { decay: 90 }, gain: 0.18 }),
      track('tom', { name: 'Fibonacci', pattern: '.xxx.x..x....x..', gain: 0.22 }),
      track('fmbass', { name: 'Bass', pattern: Array(2).fill('D2 . D3 . . D2 . . C3 . D3 . A2 . C3 . G2 . G3 . . G2 . . F3 . G3 . D3 . F3 .').join(' '),
        params: { index: 2, decay: 1.5 }, lp: 1200, gain: 0.55 }),
      track('piano', { name: 'Comp', pattern: comp(['C4+F4+A4', 'B3+F4+G4', 'C4+F4+A4', 'B3+F4+G4'], '. . c . . c . . . . c . c . . .'),
        params: { bright: 1.2, decay: 3, hammer: 0.1 }, pan: 0.15, gain: 0.68 }),
    ],
  },
  // a^2 + b^2 = c^2, and I, V, vi, IV: the four chords half of pop is built on, in G.
  pythagoras: {
    title: 'Pythagoras', bpm: 100, bars: 4,
    tracks: [
      track('kick', { pattern: 'x.......x.x.....', gain: 0.9 }),
      track('snare', { pattern: '....x.......x...', params: { tone: 0.4, decay: 14 }, gain: 0.8 }),
      track('clap', { pattern: '....x.......x...', gain: 0.25 }),
      track('hat', { pattern: '..x...x...x...x.', params: { decay: 45 }, gain: 0.25 }),
      track('sub', { name: 'Bass', rate: 2, pattern: line(['G2', 'D2', 'E2', 'C2'], 'r . . r r . . .'), params: { decay: 1.2 }, gain: 0.55 }),
      track('piano', { name: 'Chords', rate: 2, pattern: comp(['G3+B3+D4', 'F#3+A3+D4', 'G3+B3+E4', 'G3+C4+E4'], 'c . c . c c . c'),
        params: { bright: 0.9, decay: 1.4, hammer: 0.07 }, pan: -0.1, gain: 0.57 }),
      track('piano', { name: 'Melody', rate: 2, pattern: [
        'B4 . D5 . B4 A4 G4 .', 'A4 . . F#4 A4 . D5 .', 'G4 . B4 . E5 . D5 B4', 'C5 . B4 . A4 . G4 .'].join(' '),
        params: { bright: 1, decay: 1.8, hammer: 0.08 }, pan: 0.12, gain: 0.63 }),
    ],
  },
};

/** Where a new beat starts: one bar, five sounds, no hits yet. */
const rest16 = Array(16).fill('.').join(' ');
export const STARTER = {
  title: 'My beat', bpm: 96, bars: 1,
  tracks: [
    track('kick', { pattern: '................' }),
    track('snare', { pattern: '................', gain: 0.75 }),
    track('hat', { pattern: '................', params: { decay: 60 }, gain: 0.3 }),
    track('sub', { name: 'Bass', pattern: rest16, params: { decay: 1.4 }, gain: 0.7 }),
    track('piano', { name: 'Chords', pattern: rest16, params: { bright: 0.7, decay: 1.2, hammer: 0.05 }, gain: 0.55 }),
    track('piano', { name: 'Melody', pattern: rest16, params: { bright: 1, decay: 1.6, hammer: 0.08 }, gain: 0.55 }),
  ],
};

/** The first set of songs, kept for `node examples/render.mjs <id>` and the demo recordings. */
export const CLASSIC_SONGS = {
  // A smooth (infinitely differentiable) function, and a smooth half-time rap beat: Am9, Fmaj7, Dm9, E7.
  smooth: {
    title: 'Smooth Function', bpm: 140, bars: 4,
    tracks: [
      track('kick808', { pattern: 'x.........x.....x.........x..x..', params: { base: 46, punch: 70, sweep: 16, decay: 3.2, drive: 2 }, gain: 0.95 }),
      track('snare', { pattern: '........x.......', params: { tone: 0.42, body: 175, decay: 8 }, hp: 160, lp: 7000, gain: 1.5 }),
      track('clap', { pattern: '........x.......', params: { decay: 14, gap: 0.012 }, hp: 1000, gain: 0.38, pan: -0.1 }),
      track('hat', { pattern: 'x.x.x.x.x.x.x.xxx.x.x.x.x.xxx.x.', params: { metal: 0.2, decay: 70 }, hp: 7000, gain: 0.35, pan: 0.2 }),
      track('sub808', { name: '808', pattern: ['A1', 'F1', 'D2', 'E1'].map((r) => `${r} . . . . . . . . . ${r} . . . . .`).join(' '), gain: 0.36 }),
      track('piano', { pattern: ['A3+C4+E4+G4+B4', 'F3+A3+C4+E4', 'D3+F3+A3+C4+E4', 'E3+G#3+B3+D4'].map((c) => `${c} . . ${c} . . . .`).join(' '), rate: 2, params: { bright: 0.7, decay: 1.4, hammer: 0.06 }, lp: 4500, pan: -0.08, gain: 0.5 }),
      track('choir', { pattern: 'A4+C5+E5 F4+A4+C5 D4+F4+A4 E4+G#4+B4', lp: 1400, gain: 0.1 }),
      track('crackle', { name: 'Crackle' }),
    ],
  },
  // tanh(drive * sin(...)): the 808 kick is a sine pushed through the hyperbolic tangent.
  trap: {
    title: 'Hyperbolic 808', bpm: 140, bars: 4,
    tracks: [
      track('kick808', { pattern: 'x.........x.....x.........x..x..' }),
      track('clap', { pattern: '........x.......', gain: 0.5 }),
      track('hat', { pattern: 'x.x.x.x.x.x.xxxxx.x.x.x.x.x.x.x.', params: { decay: 80 }, gain: 0.3 }),
      track('rim', { pattern: '...x.....x....x.', gain: 0.22 }),
      track('piano', {
        pattern: 'A4 . . C5 . . E5 . D5 . . C5 . . A4 . G4 . . . A4 . . C5 . . . . . . . .',
        params: { bright: 1, decay: 2.2, hammer: 0.08 }, echo: 0.2, gain: 0.45,
      }),
      track('choir', { pattern: chords(['Am', 'F', 'C', 'G'], -1), gain: 0.3 }),
    ],
  },
  // Four on the floor, and floor() is a function too.
  house: {
    title: 'Floor Function', bpm: 124, bars: 4,
    tracks: [
      track('kick'),
      track('clap'),
      track('hat', { pattern: '..x...x...x...x.', params: { decay: 30 } }),
      track('shaker', { gain: 0.18 }),
      track('sawbass', { pattern: bassline(['C', 'Am', 'F', 'G'], '. . x .') }),
      track('piano', { pattern: arp(['C', 'Am', 'F', 'G']), params: { decay: 3, hammer: 0.08 }, pan: 0.2, echo: 0.2, gain: 0.4 }),
      track('supersaw', { pattern: chords(['C', 'Am', 'F', 'G']) }),
    ],
  },
  // Sawtooth bass and pads: each saw is a Fourier series of sines.
  synthwave: {
    title: 'Fourier Drive', bpm: 100, bars: 4,
    tracks: [
      track('kick', { params: { decay: 8 } }),
      track('snare', { params: { tone: 0.45, decay: 13 }, echo: 0.2, gain: 0.6 }),
      track('hat', { pattern: 'x.x.x.x.x.x.x.x.', params: { decay: 60 }, gain: 0.28 }),
      track('sawbass', { pattern: bassline(['Am', 'F', 'C', 'G'], 'x .'), params: { sub: 0.4, decay: 4 }, lp: 900, gain: 0.55 }),
      track('piano', {
        pattern: 'E5 . . . A5 . . . G5 . E5 . . . D5 . C5 . . . . . . . A4 . C5 . D5 . . . E5 . . . G5 . . . E5 . D5 . C5 . . . D5 . . . . . B4 . D5 . . . G5 . . .',
        params: { bright: 1, decay: 1.8 }, echo: 0.25, gain: 0.45,
      }),
      track('choir', { pattern: chords(['Am', 'F', 'C', 'G']), gain: 0.4 }),
    ],
  },
  // The wobble is a saw multiplied by a slow sine: saw(f*tau) * (0.55 + 0.45*sin(TAU*rate*beat)).
  dubstep: {
    title: 'Sine of the Times', bpm: 140, bars: 4,
    tracks: [
      track('kick', { pattern: 'x.........x.....', params: { decay: 6 } }),
      track('snare', { pattern: '........x.......', params: { tone: 0.3, decay: 10 }, gain: 0.7 }),
      track('hat', { pattern: '..x...x...x...x.', gain: 0.3 }),
      track('wobble', {
        name: 'Wobble', pattern: 'C2 . . . . . . . . . . . . . . . Eb2 . . . . . . . G1 . . . . . . . C2 . . . . . . . . . . . . . . . Bb1 . . . . . . . G1 . . . Ab1 . . .',
        params: { rate: 3 }, gain: 0.7,
      }),
      track('piano', { pattern: 'G4 . . . Eb4 . . . F4 . . . D4 . . .', rate: 1, params: { decay: 2.4 }, gain: 0.4 }),
      track('riser', { name: 'Riser', pattern: '.'.repeat(56) + 'x.......', params: { rise: 1 }, gain: 0.3 }),
    ],
  },
  // A triangle wave with a slow sine wobble on its pitch.
  lofi: {
    title: 'Trig Homework', bpm: 84, bars: 4,
    tracks: [
      track('kick', { pattern: 'x.....x...x.....', params: { decay: 9, punch: 90 } }),
      track('snare', { pattern: '....x.......x...', params: { tone: 0.5, decay: 12 }, lp: 4000 }),
      track('hat', { pattern: 'x.x.x.x.x.x.x.xx', gain: 0.25, params: { decay: 70 } }),
      track('piano', { name: 'Chords', pattern: chords(['Am', 'F', 'C', 'G']).split(' ').map((c) => `${c} . . . . . . .`).join(' '), rate: 2, params: { bright: 0.5, decay: 1 }, lp: 2600, gain: 0.45 }),
      track('sub', { pattern: roots(['Am', 'F', 'C', 'G']).split(' ').map((n) => `${n} . . . . . . . . . . . . . . .`).join(' ') }),
      track('piano', { pattern: 'E4 . . . . . G4 . . . . . C5 . . . . . . . B4 . . . . . . . . . . .', params: { bright: 0.5, decay: 1.2 }, lp: 3000, gain: 0.4 }),
    ],
  },
  // Square waves: sqr(f*tau, duty).
  chip: {
    title: 'Square One', bpm: 140, bars: 4,
    tracks: [
      track('kick', { pattern: 'x.......x.x.....', params: { decay: 12 } }),
      track('snare', { pattern: '....x.......x...', params: { tone: 0.2, decay: 25 } }),
      track('chip', { pattern: arp(['C', 'G', 'Am', 'F']) }),
      track('lead', { pattern: 'C5 . . . G5 . . . E5 . . . . . . . D5 . . . B4 . . . G4 . . . . . . . A4 . . . C5 . . . E5 . . . . . . . F5 . . . E5 . . . C5 . . . . . . .', gain: 0.3 }),
      track('sawbass', { pattern: bassline(['C', 'G', 'Am', 'F'], 'x .'), lp: 900 }),
    ],
  },
};
