// The live feed inside a Claude artifact, on the artifact's own shared database.
//
// The sandbox can't reach Supabase, so here each person keeps one document, feed/<their id>,
// holding the beats they posted and the beats they liked. Everyone reads every document; each
// person writes only their own (the owner can tidy anyone's). The feed is all of them merged,
// newest first, and a beat's likes are how many people's documents list it.
//
// Uses the same markup as feed.js: #feed, #feed-list, #post-btn and #post-dialog.

const MAX_POSTS = 8;            // per person: keeps one document well under the store's size cap
const SHOW = 40;
const COLORS = ['#ff3cac', '#ffb020', '#00e5ff', '#9d7bff', '#b6ff3c'];
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

function ago(ms) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)}d ago`;
  return new Date(ms).toLocaleDateString();
}

/** deps: { h, toast, getSong, loadBeat(song, beat), slim } */
export async function initArtifactFeed({ h, toast, getSong, loadBeat, slim }) {
  const list = document.getElementById('feed-list');
  const status = document.getElementById('feed-status');
  const postBtn = document.getElementById('post-btn');
  const dialog = document.getElementById('post-dialog');
  const form = document.getElementById('post-form');
  const postError = document.getElementById('post-error');
  const submit = document.getElementById('post-submit');
  const titleIn = document.getElementById('post-title');
  const authorIn = document.getElementById('post-author');
  document.querySelector('#post-dialog .small').textContent =
    'Everyone who can open this page can hear and remix what you post. You keep your newest 8.';
  document.querySelector('.feed-head p').textContent =
    'Beats people made here. Tap one to load it, play it and remix it.';
  document.getElementById('feed-more').hidden = true;

  const setStatus = (text) => { status.textContent = text; };
  postBtn.disabled = true;
  setStatus('Loading…');

  const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
  const me = user ? await user.id() : null;
  if (!db) { setStatus('Sign in to Claude to see and post beats.'); return; }
  const owner = (await user?.isOwner()) ?? false;
  const canWrite = me ? (await user.can('data.write')) !== false : false;   // null = not told: let a refused write decide

  let mine = { author: '', beats: [], liked: [] };   // this viewer's document, as last read
  let docs = [];                                     // everyone's documents
  let current = null;
  let busy = Promise.resolve();                      // one write at a time to my document
  const myDoc = me ? db.doc(`feed/${me}`) : null;

  const save = (next) => {
    mine = next;
    busy = busy.then(() => myDoc.set(next)).catch((e) => {
      toast(e?.code === 'quota_exceeded' ? 'The feed is full. Ask the page owner to clear old beats.'
        : e?.code === 'invalid_argument' ? "You can listen here but this page doesn't let you post." : "Couldn't save. Try again.");
      throw e;
    });
    return busy;
  };

  // --- Rendering: rebuild the list from every document --------------------------------
  function render() {
    const likes = new Map();
    const all = [];
    for (const d of docs) {
      const body = d.data() ?? {};
      for (const id of Array.isArray(body.liked) ? body.liked : []) likes.set(id, (likes.get(id) ?? 0) + 1);
      for (const b of Array.isArray(body.beats) ? body.beats : []) {
        if (!b || typeof b.id !== 'string' || typeof b.song !== 'object') continue;
        all.push({ ...b, title: clip(b.title, 60) || 'Untitled', author: clip(body.author, 30) || 'Someone', at: +b.at || 0, owner: d.id });
      }
    }
    all.sort((a, b) => b.at - a.at);
    list.textContent = '';
    if (!all.length) {
      list.append(h('li', { class: 'feed-empty', id: 'feed-empty', text: canWrite ? 'No beats yet. Be the first to post one!' : 'No beats yet.' }));
      return;
    }
    for (const beat of all.slice(0, SHOW)) {
      const color = COLORS[[...beat.id].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];
      const n = likes.get(beat.id) ?? 0;
      const liked = mine.liked.includes(beat.id);
      const like = h('button', { class: `feed-like${liked ? ' on' : ''}`, text: `♥ ${n}`, title: liked ? 'Unlike' : 'Like',
        'aria-label': `${liked ? 'Unlike' : 'Like'} ${beat.title}`, 'aria-pressed': String(liked), disabled: !canWrite });
      like.addEventListener('click', () => {
        const on = mine.liked.includes(beat.id);
        save({ ...mine, liked: on ? mine.liked.filter((x) => x !== beat.id) : [...mine.liked, beat.id].slice(-300) }).then(render, render);
        render();
      });
      const kids = [
        h('button', { class: 'feed-play', title: `Load "${beat.title}" and play it`, onclick: () => open(beat) },
          h('span', { class: 'feed-dot', style: `--c: ${color}` }),
          h('span', { class: 'feed-text' }, h('b', { text: beat.title }),
            h('small', { text: `by ${beat.author} · ${ago(beat.at)}${beat.song?.bpm ? ` · ${Number(beat.song.bpm) || ''} bpm` : ''}` }))),
        like,
      ];
      // Your own beats, and anyone's for the page owner, can be taken down.
      if (beat.owner === me || owner) {
        kids.push(h('button', { class: 'feed-report', text: '×', title: 'Remove this beat', 'aria-label': `Remove ${beat.title}`,
          onclick: () => remove(beat) }));
      }
      const li = h('li', { class: `feed-item${beat.id === current ? ' on' : ''}` }, ...kids);
      list.append(li);
    }
  }

  function open(beat) {
    current = beat.id;
    loadBeat(beat.song, beat);
    render();
  }

  async function remove(beat) {
    if (!confirm(`Remove "${beat.title}" from the feed?`)) return;
    try {
      if (beat.owner === me) await save({ ...mine, beats: mine.beats.filter((b) => b.id !== beat.id) });
      else {
        const ref = db.doc(`feed/${beat.owner}`);
        const snap = await ref.get();
        const body = snap.data();
        if (body) await ref.set({ ...body, beats: (body.beats ?? []).filter((b) => b.id !== beat.id) });
      }
      toast('Removed');
    } catch { /* save() already said why */ }
  }

  // --- Live: one subscription to the whole feed collection -----------------------------
  let loaded = false;
  const slow = setTimeout(() => { if (!loaded) setStatus("Can't reach the feed yet. You can still make beats."); }, 10000);
  db.collection('feed').onSnapshot((snap) => {
    docs = snap.docs;
    const own = docs.find((d) => d.id === me)?.data();
    // Take my document from the store unless a write of mine is still on its way.
    if (own && !snap.metadata.hasPendingWrites) {
      mine = { author: clip(own.author, 30), beats: Array.isArray(own.beats) ? own.beats : [], liked: Array.isArray(own.liked) ? own.liked : [] };
    }
    if (!snap.metadata.fromCache) {
      loaded = true;
      clearTimeout(slow);
      setStatus(canWrite ? '' : 'You can play and remix these. Posting needs Contributor access to this page.');
      postBtn.disabled = !canWrite;
    }
    render();
  }, () => {
    clearTimeout(slow);
    setStatus("The feed isn't available right now. You can still make and share beats.");
  });
  setInterval(render, 60000);   // keep "5m ago" fresh

  // --- Posting --------------------------------------------------------------------------
  postBtn.addEventListener('click', () => {
    const song = getSong();
    titleIn.value = song.title && !/^(Shared beat|From the feed|Feed:|Blank)/.test(song.title) ? song.title : '';
    authorIn.value = mine.author;
    postError.textContent = '';
    dialog.showModal();
    (titleIn.value ? authorIn : titleIn).focus();
  });
  form.addEventListener('submit', async (e) => {
    if (e.submitter?.value !== 'post') return;
    e.preventDefault();
    const title = clip(titleIn.value, 60), author = clip(authorIn.value, 30);
    if (!title || !author) { postError.textContent = 'Give it a title and your name.'; return; }
    const song = slim(getSong());
    if (JSON.stringify(song).length > 20000) { postError.textContent = 'This beat is too big to post. Try fewer sounds.'; return; }
    const beat = { id: `${me.slice(0, 12)}-${Date.now().toString(36)}`, title, at: Date.now(), song };
    submit.disabled = true;
    try {
      await save({ author, beats: [beat, ...mine.beats].slice(0, MAX_POSTS), liked: mine.liked });
      current = beat.id;
      dialog.close();
      toast('Posted to the feed');
      document.getElementById('feed').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch {
      postError.textContent = "Couldn't post. Try again.";
    } finally {
      submit.disabled = false;
    }
  });
}
