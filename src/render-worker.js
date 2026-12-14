// Renders songs off the main thread, so the page keeps drawing while a new mix is computed.
import { renderSong } from './equalizer.js';

onmessage = (e) => {
  const { id, song, sampleRate } = e.data;
  try {
    const r = renderSong(song, { sampleRate, stems: true, normalize: false });
    const transfer = [r.left.buffer, r.right.buffer, ...(r.stems ?? []).filter(Boolean).map((s) => s.buffer)];
    postMessage({ id, r }, [...new Set(transfer)]);
  } catch (err) {
    postMessage({ id, error: String(err) });
  }
};
