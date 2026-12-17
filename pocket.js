/* Storyteller Pocket: your stories, assets and ideas on your phone. Works offline; data lives only in this browser.
   Phone <-> laptop sync is an encrypted file you move yourself (AirDrop, WhatsApp, email, a drive). */
(function () {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => Array.prototype.slice.call(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => Date.now() / 1000;
const uid = () => Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(5)), b => ('0' + b.toString(16)).slice(-2)).join('');
const words = t => (String(t || '').match(/\S+/g) || []).length;
const clone = o => JSON.parse(JSON.stringify(o));
const TYPES = window.ASSET_TYPES || [];
const S = { tab: 'stories', stack: [], size: 18, rate: 1, speaking: false, last: 0, mem: false };

/* ---------- storage (IndexedDB) */
const STORES = ['kv', 'works', 'assets', 'universes', 'inbox', 'jobs', 'results', 'backups'];
let db = null; const memdb = {};
const openDB = () => new Promise((res, rej) => {
  if (!window.indexedDB) return rej(new Error('no idb'));
  const r = indexedDB.open('storyteller-pocket', 1);
  r.onupgradeneeded = () => STORES.forEach(n => r.result.createObjectStore(n, { keyPath: n === 'kv' ? 'k' : 'id' }));
  r.onsuccess = () => { db = r.result; res(); }; r.onerror = () => rej(r.error);
});
const rq = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const st = (n, m) => db.transaction(n, m).objectStore(n);
const all = async n => S.mem ? Object.values(memdb[n] || {}) : rq(st(n).getAll());
const get = async (n, k) => S.mem ? (memdb[n] || {})[k] : rq(st(n).get(k));
const put = async (n, v) => { if (S.mem) { (memdb[n] = memdb[n] || {})[v.id || v.k] = v; return; } await rq(st(n, 'readwrite').put(v)); };
const del = async (n, k) => { if (S.mem) { delete (memdb[n] || {})[k]; return; } await rq(st(n, 'readwrite').delete(k)); };
const kget = async (k, d) => { const r = await get('kv', k); return r ? r.v : d; };
const kset = (k, v) => put('kv', { k, v });

/* ---------- small UI helpers */
let tt = 0;
function toast(m, bad) { const t = $('#toast'); t.textContent = m; t.className = 'show' + (bad ? ' err' : ''); clearTimeout(tt); tt = setTimeout(() => { t.className = ''; }, 3200); }
function modal(html, wire) {
  const m = $('#modal'); m.hidden = false; m.innerHTML = '<div class="sheet">' + html + '</div>';
  const close = () => { m.hidden = true; m.innerHTML = ''; };
  m.onclick = e => { if (e.target === m) close(); };
  if (wire) wire($('.sheet', m), close); return close;
}
const ask = (title, label, val = '', multi = false) => new Promise(res => {
  modal(`<h2>${esc(title)}</h2><label>${esc(label)}</label>${multi ? `<textarea id="q">${esc(val)}</textarea>` : `<input type="text" id="q" value="${esc(val)}">`}<div class="row sp" style="margin-top:12px"><button class="btn" data-a="no">Cancel</button><button class="btn primary" data-a="ok">OK</button></div>`,
    (s, close) => { s.onclick = e => { const a = e.target.dataset.a; if (a) { const v = $('#q', s).value.trim(); close(); res(a === 'ok' && v ? v : null); } }; setTimeout(() => $('#q', s).focus(), 50); });
});
const yes = (title, text, ok = 'OK') => new Promise(res => modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row sp"><button class="btn" data-a="no">Cancel</button><button class="btn primary" data-a="ok">${esc(ok)}</button></div>`,
  (s, close) => { s.onclick = e => { const a = e.target.dataset.a; if (a) { close(); res(a === 'ok'); } }; }));
function setBar(title, back) {
  $('#ttl').textContent = title; const b = $('#back'); b.hidden = !back; document.body.classList.toggle('sub', !!back);
  $('#barx').innerHTML = !back && S.tab !== 'settings' ? '<button class="ib flat" id="gear" aria-label="More"><svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>' : '';
  const g = $('#gear'); if (g) g.onclick = () => show('settings');
}
const hueOf = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
const CHEV = '<span class="chev"><svg class="ic" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></span>';
function nav(fn) { S.stack.push(fn); fn(); }
function pop() { stopSpeak(); S.stack.pop(); const f = S.stack[S.stack.length - 1]; if (f) f(); else show(S.tab); }
async function saveWork(w, touch = true) { if (touch) w.updated = now(); await put('works', w); }
const sortNew = a => a.slice().sort((x, y) => (y.updated || 0) - (x.updated || 0));

/* ---------- read aloud, dictation */
const EL = { a: null, run: 0 };
function stopSpeak() { EL.run++; try { if (EL.a) { EL.a.pause(); EL.a.removeAttribute('src'); } } catch (e) { } try { speechSynthesis.cancel(); } catch (e) { } S.speaking = false; const b = $('#spk'); if (b) b.textContent = '🔊 Read'; const r = $('#rs'); if (r) r.textContent = '🔊'; }
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA=';
function elChunks(text) {
  const parts = String(text).replace(/\s+\n/g, '\n').match(/[^.!?\n]+[.!?]*["”']?\s*/g) || [String(text)], out = []; let cur = '';
  parts.forEach(p => { if ((cur + p).length > 1800 && cur) { out.push(cur.trim()); cur = p; } else cur += p; }); if (cur.trim()) out.push(cur.trim()); return out;
}
async function elFetch(v, text) {
  const r = await fetch('https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(v.id) + '?output_format=mp3_44100_64', { method: 'POST', headers: { 'xi-api-key': v.key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' }, body: JSON.stringify({ text, model_id: v.model || 'eleven_flash_v2_5', voice_settings: { speed: v.speed || 1 } }) });
  if (!r.ok) { let m = ''; try { const j = await r.json(); m = (j.detail && (j.detail.message || j.detail)) || ''; } catch (e) { } const e = new Error(r.status === 401 ? 'ElevenLabs did not accept the key. Check it in More → Voice.' : r.status === 402 || r.status === 429 ? 'ElevenLabs says you are out of credits or going too fast. Using the phone voice.' : 'ElevenLabs problem (' + r.status + '). ' + (typeof m === 'string' ? m : '')); e.code = r.status; throw e; }
  return URL.createObjectURL(await r.blob());
}
async function speakEleven(text, v) {
  const run = ++EL.run; S.speaking = true; const b = $('#spk'); if (b) b.textContent = '⏹ Stop'; const rb = $('#rs'); if (rb) rb.textContent = '⏹';
  if (!EL.a) EL.a = new Audio(); const a = EL.a; a.src = SILENT; try { a.play().catch(() => { }); } catch (e) { }
  const ch = elChunks(text); let nxt = elFetch(v, ch[0]);
  for (let i = 0; i < ch.length; i++) {
    let url; try { url = await nxt; } catch (e) { if (run === EL.run) { stopSpeak(); toast(e.message, true); if (e.code !== 401) deviceSpeak(ch.slice(i).join(' ')); } return; }
    if (run !== EL.run) { URL.revokeObjectURL(url); return; }
    if (i + 1 < ch.length) nxt = elFetch(v, ch[i + 1]); nxt.catch(() => { });
    a.src = url; a.playbackRate = 1;
    await new Promise(res => { a.onended = res; a.onerror = res; a.play().catch(res); });
    URL.revokeObjectURL(url); if (run !== EL.run) return;
  }
  if (run === EL.run) stopSpeak();
}
let VOICE = null;
function speak(text) {
  const v = VOICE;
  if (v && v.on && v.key && v.id) { stopSpeak(); return speakEleven(text, v); }
  deviceSpeak(text);
}
function deviceSpeak(text) {
  if (!('speechSynthesis' in window)) return toast('This phone has no reading voice.', true);
  stopSpeak(); S.speaking = true; const b = $('#spk'); if (b) b.textContent = '⏹ Stop';
  const parts = (text.match(/[^.!?\n]+[.!?]*["”']?\s*/g) || [text]); const chunks = []; let cur = '';
  parts.forEach(p => { if ((cur + p).length > 220 && cur) { chunks.push(cur); cur = p; } else cur += p; }); if (cur.trim()) chunks.push(cur);
  chunks.forEach((c, i) => { const u = new SpeechSynthesisUtterance(c); u.rate = S.rate; if (i === chunks.length - 1) u.onend = stopSpeak; speechSynthesis.speak(u); });
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function dictate(target, btn) {
  if (!SR) return toast('Dictation isn’t available in this browser. Use your keyboard’s microphone key instead.', true);
  if (S.rec) { S.rec.stop(); return; }
  const r = new SR(); S.rec = r; r.continuous = true; r.interimResults = false; r.lang = navigator.language || 'en-US'; btn.textContent = '⏹ Stop';
  r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) { target.value += (target.value && !/\s$/.test(target.value) ? ' ' : '') + e.results[i][0].transcript.trim(); target.dispatchEvent(new Event('input')); } };
  r.onend = () => { S.rec = null; btn.textContent = '🎤 Dictate'; }; r.onerror = e => { toast('Dictation stopped: ' + (e.error || 'error'), true); };
  r.start();
}

/* ---------- tabs */
function show(tab) {
  stopSpeak(); S.tab = tab; S.stack = []; S.cur = null; $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  ({ stories: vStories, ideas: vIdeas, assets: vAssets, sync: vSync, settings: vSettings })[tab]();
}

/* ---------- stories */
const ago = t => { const d = Math.max(0, now() - (t || 0)); return d < 3600 ? Math.max(1, Math.floor(d / 60)) + 'm' : d < 86400 ? Math.floor(d / 3600) + 'h' : d < 86400 * 99 ? Math.floor(d / 86400) + 'd' : '99d+'; };
const lastLine = w => { const c = w.chapters.slice().reverse().find(x => (x.text || '').trim()); if (!c) return w.request || 'No writing yet'; const t = c.text.trim().replace(/\s+/g, ' '), ss = t.match(/[^.!?]+[.!?]+["”’']?/g); return (ss ? ss[ss.length - 1] : t.slice(-90)).trim(); };
const covStyle = t => { const h = hueOf(t); return `--c1:hsl(${h} 62% 46%);--c2:hsl(${(h + 40) % 360} 58% 24%)`; };
const BOOK = '<svg class="ic" viewBox="0 0 24 24"><path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/></svg>';
async function newStory() {
  const t = await ask('New story', 'Title'); if (!t) return; const r = await ask('What is it about?', 'A line or two (optional)', '', true) || '';
  const w = { id: uid(), title: t.slice(0, 200), type: 'story', status: 'draft', genres: [], request: r, tone: '', bible: '', format: 'prose', art_style: '', art_negative: '', created: now(), updated: now(), links: [],
    chapters: [{ id: uid(), title: 'Chapter 1', beat: '', text: '', summary: '', status: 'outline', updated: now() }] };
  await put('works', w); nav(() => vWork(w.id));
}
async function vStories() {
  setBar('Stories'); const every = sortNew(await all('works')), f = S.sfilter || 'all';
  const ws = every.filter(w => f === 'all' || (f === 'done' ? w.status === 'complete' : w.status !== 'complete'));
  let h = every.length ? `<div class="chips">${[['all', 'All'], ['draft', 'Drafts'], ['done', 'Complete']].map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-sf="${k}">${l}</button>`).join('')}</div>` : '';
  h += await goalCardHtml();
  const rs = f === 'all' ? await kget('resume', null) : null, rw = rs && every.find(x => x.id === rs.w), rc = rw && rw.chapters.find(x => x.id === rs.c);
  if (rc) h += `<div class="cont tap" id="cont"><div class="rcov${covCls(rw)}" style="${covBg(rw)}">${covLetter(rw)}</div><div class="meta"><div class="k">Continue ${rs.rd ? 'reading' : 'writing'}</div><div class="t">${esc(rw.title)}</div><div class="m">${esc(rc.title)} · ${Math.round((rs.r || 0) * 100)}%</div></div><span class="play">▶</span></div>`;
  const lb = await kget('lastbk', 0), born = every.length ? Math.min(...every.map(x => x.created || now())) : now();
  if (every.length && now() - Math.max(lb, born) > 14 * 86400) h += '<div class="card"><h3>Back up your stories</h3><p class="mut">Clearing Safari data would erase everything on this phone. Save a backup file now.</p><button class="btn primary sm" id="bkgo">Back up</button></div>';
  if (ws.length >= 4) h += `<div class="h2">Jump back in</div><div class="rail">${ws.slice(0, 6).map(w => `<div class="it tap" data-wc="${w.id}"><div class="pcov${covCls(w)}" style="${covBg(w)}">${w.cover && w.cover.img ? '' : '<span>' + esc(w.title) + '</span>'}</div><div class="t">${esc(w.title)}</div><div class="m">${w.chapters.length} ch · ${words(w.chapters.map(c => c.text).join(' ')).toLocaleString()} words</div></div>`).join('')}</div>`;
  h += '<div class="banner tap" id="sur"><div><b>Surprise me</b><span>A new story from the cloud AI</span></div><i>🎲</i></div>';
  if (!every.length) h += `<div class="empty2"><div class="glyph">${BOOK}</div><h3>Create your own stories</h3><p>Write with the cloud AI, or sync with your laptop to bring your stories over. Everything stays on this phone until you sync.</p><button class="btn light" id="newst2">Create a story</button></div>`;
  else if (!ws.length) h += '<p class="mut" style="text-align:center;margin:30px 0">Nothing here yet.</p>';
  else h += '<div class="h2">All stories</div>' + ws.map(w => `<div class="lrow tap" data-w="${w.id}"><div class="rcov${covCls(w)}" style="${covBg(w)}">${covLetter(w)}</div><div class="meta"><div class="t">${esc(w.title)}</div><div class="m">${esc(lastLine(w))}</div></div><span class="ago">${ago(w.updated)}</span></div>`).join('');
  h += '<button class="fab" id="newst" aria-label="New story"><svg class="ic" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>';
  $('#view').innerHTML = h;
  $$('[data-w],[data-wc]').forEach(c => c.onclick = () => nav(() => vWork(c.dataset.w || c.dataset.wc)));
  $$('[data-sf]').forEach(b => b.onclick = () => { S.sfilter = b.dataset.sf; vStories(); });
  $('#goal').onclick = goalSheet; if ($('#cont')) $('#cont').onclick = () => openResume(rs); if ($('#bkgo')) $('#bkgo').onclick = backupSheet;
  $('#sur').onclick = surprise; $('#newst').onclick = newStory; if ($('#newst2')) $('#newst2').onclick = newStory;
}
async function vWork(id) {
  const w = await get('works', id); if (!w) return pop(); setBar(w.title, true); S.cur = null;
  $('#view').innerHTML = w.chapters.map((c, i) => `<div class="lrow tap" data-c="${c.id}"><div class="num">${i + 1}</div><div class="meta"><div class="t">${esc(c.title)}</div><div class="m">${c.summary ? esc(c.summary) : words(c.text).toLocaleString() + ' words' + (c.text ? '' : ' · empty')}</div></div>${CHEV}</div>`).join('')
    + `<div class="row"><button class="btn" id="addc">＋ Chapter</button><button class="btn" id="nud">💡 3 nudges</button><button class="btn" id="ren">Rename</button><button class="btn" id="sty">🎨 Style</button><button class="btn" id="bib">📝 Story notes</button><button class="btn" id="lst">📚 Learned style</button><button class="btn" id="cvr">🖼️ Cover</button><button class="btn" id="rca">📝 Recap all</button><button class="btn" id="exp">⬇️ Export</button></div><p class="mut">“Nudges” are quick craft prompts that work offline. For ideas written by your laptop’s AI, use <b>Ask the laptop</b> in a chapter.</p>`;
  $$('[data-c]').forEach(c => c.onclick = () => nav(() => vChapter(id, c.dataset.c)));
  $('#addc').onclick = async () => { w.chapters.push({ id: uid(), title: 'Chapter ' + (w.chapters.length + 1), beat: '', text: '', summary: '', status: 'outline', updated: now() }); await saveWork(w); vWork(id); };
  $('#ren').onclick = async () => { const t = await ask('Rename story', 'Title', w.title); if (t) { w.title = t.slice(0, 200); await saveWork(w); vWork(id); } };
  $('#nud').onclick = () => nudges(w, w.chapters[w.chapters.length - 1]);
  $('#sty').onclick = async () => { const t = await ask('Style', 'How should it sound? Voice, tense, mood, things to avoid. The AI follows this every time.', w.tone || '', true); if (t) { w.tone = t.slice(0, 1500); await saveWork(w); toast('Saved'); } };
  $('#lst').onclick = async () => { const st = await kget('styles', []);
    modal(`<h2>📚 Learned style</h2><p class="mut">${st.length ? 'Pick the style this story should follow.' : 'No styles yet. Add a book in More, then Style Lab.'}</p><div class="card tap" data-ls="">None${w.style_id ? '' : ' ✓'}</div>` + st.map(s => `<div class="card tap" data-ls="${s.id}"><h3>${esc(s.name)}${w.style_id === s.id ? ' ✓' : ''}</h3><div class="mut">${esc(s.guide.slice(0, 110))}…</div></div>`).join('') + '<button class="btn" data-a="x">Close</button>',
      (sh, close) => { sh.onclick = async e => { const c = e.target.closest('[data-ls]'); if (c) { w.style_id = c.dataset.ls || ''; await saveWork(w); close(); toast(w.style_id ? 'Style set' : 'Style cleared'); vWork(id); } else if (e.target.dataset.a) close(); }; }); };
  $('#cvr').onclick = () => coverSheet(w); $('#rca').onclick = () => recapAll(w); $('#exp').onclick = () => exportSheet(w);
  $('#bib').onclick = async () => { const t = await ask('Story notes', 'Who is in it, where it is set, what must stay true. The AI reads this every time.', w.bible || w.request || '', true); if (t) { w.bible = t.slice(0, 4000); await saveWork(w); toast('Saved'); } };
}
const NUDGE = {
  start: ['Open on a concrete, surprising detail instead of explaining the setting.', 'Give your main character something small they want in this very scene.', 'Start in the middle of an action, then let the backstory leak in later.', 'What does your character notice that nobody else would? Put it in the first paragraph.', 'Hint at the problem in the first page, without solving or naming it.', 'Let two characters disagree about something trivial; make it reveal who they are.'],
  mid: ['Raise the cost: what could your character lose if this scene goes wrong?', 'Cut the line of dialogue that only explains. Let the subtext carry it.', 'Add one sensory detail that is not sight (a sound, a smell, a texture).', 'Make someone want the opposite of what your hero wants, and let them be reasonable.', 'Slow down the key moment: stay in it a few more sentences than feels natural.', 'Ask what your character is afraid to say. Make them nearly say it.'],
  end: ['End on an image or action, not an explanation.', 'Leave one question open that makes the reader turn the page.', 'Show how the scene changed something between two characters.', 'Echo a detail from your first page, but changed.', 'Does the last line carry a feeling? Try cutting the sentence before it.', 'Make a promise to the reader about what comes next.']
};
function nudges(w, ch) {
  const stage = !ch || !ch.text ? 'start' : words(ch.text) > 700 ? 'end' : 'mid'; const pool = NUDGE[stage].slice();
  const pick = []; while (pick.length < 3) pick.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  modal(`<h2>💡 Three nudges</h2>${pick.map((p, i) => `<div class="card"><div>${esc(p)}</div><button class="btn sm" data-save="${i}" style="margin-top:6px">Save to ideas</button></div>`).join('')}<div class="note">These are craft prompts that work with no laptop and no internet. They don’t know your plot. For ideas that do, tap <b>Ask the laptop</b> inside a chapter.</div><button class="btn" data-a="x">Close</button>`,
    (s, close) => { s.onclick = async e => { if (e.target.dataset.a) close(); const i = e.target.dataset.save; if (i != null) { await put('inbox', { id: uid(), text: pick[i], created: now(), done: false, kind: 'idea', work_id: w.id }); e.target.disabled = true; toast('Saved to Ideas'); } }; });
}
async function vChapter(wid, cid, edit) {
  stopSpeak(); const w = await get('works', wid); const c = w && w.chapters.find(x => x.id === cid); if (!c) return pop(); setBar(c.title, true);
  S.cur = { w: wid, c: cid }; const pr = S.pendR; S.pendR = null; kset('resume', { w: wid, c: cid, r: pr || 0, at: now(), rd: 0 });
  if (!edit) {
    $('#view').innerHTML = `<div class="row tools"><button class="btn sm primary" id="wn">✨ Write next</button><button class="btn sm" id="rm">📖 Reading mode</button><button class="btn sm" id="ed1">✏️ Edit</button><button class="btn sm" id="id3">💡 Ideas</button><button class="btn sm" id="ck">🔎 Check</button><button class="btn sm" id="rc">📝 Recap</button><button class="btn sm" id="spk">🔊 Read</button><button class="btn sm" id="aa">Aa</button><button class="btn sm" id="fm">A−</button><button class="btn sm" id="fp">A+</button><button class="btn sm" id="ask">🖥️ Ask the laptop</button></div>
      <div class="read">${c.text ? c.text.split(/\n+/).map(p => '<p>' + esc(p) + '</p>').join('') : '<p class="mut">This chapter is empty. Tap Edit to write or dictate.</p>'}</div>`;
    $('#spk').onclick = () => S.speaking ? stopSpeak() : speak(c.text || ''); $('#ed1').onclick = () => { stopSpeak(); vChapter(wid, cid, true); };
    $('#fm').onclick = () => { S.size = Math.max(13, S.size - 1); kset('size', S.size); applyType(); }; $('#fp').onclick = () => { S.size = Math.min(34, S.size + 1); kset('size', S.size); applyType(); };
    $('#aa').onclick = () => prefSheet({}); $('#rm').onclick = () => openReader(w, w.chapters.indexOf(c), 0); $('#ck').onclick = () => checkSheet(w, c); $('#rc').onclick = () => recapSheet(w, c);
    if (pr) requestAnimationFrame(() => { const v = $('#view'), m = v.scrollHeight - v.clientHeight; v.scrollTop = pr * m; });
    if (S.autoReader) { S.autoReader = false; openReader(w, w.chapters.indexOf(c), pr || 0); }
    $('#ask').onclick = () => askLaptop(w, c);
    $('#wn').onclick = () => writeSheet(w, c, '');
    $('#id3').onclick = () => ideasSheet(w, c);
  } else {
    $('#view').innerHTML = `<div class="row" style="margin-bottom:8px"><button class="btn sm" id="mic">🎤 Dictate</button><button class="btn sm" id="rw">✨ Rewrite</button><button class="btn sm" id="aa2">Aa</button><button class="btn sm" id="done">✓ Done</button><span class="mut" id="wc"></span></div><textarea id="ed" placeholder="Write here…"></textarea><p class="mut" id="dnote">${SR ? 'Dictation uses your phone’s speech service, which may send audio online. Typing stays fully offline.' : 'Tip: your keyboard’s microphone key also dictates.'}</p>`;
    const ta = $('#ed'); ta.value = c.text || ''; const wc = () => { $('#wc').textContent = words(ta.value).toLocaleString() + ' words'; }; wc();
    c.versions = c.versions || []; let tm = 0, snap = false;
    ta.oninput = () => { wc(); clearTimeout(tm); tm = setTimeout(save, 500); };
    async function save() { const before = words(c.text); if (!snap && c.text && c.text !== ta.value) { c.versions.unshift({ at: now(), text: c.text }); c.versions = c.versions.slice(0, 5); snap = true; } c.text = ta.value; c.updated = now(); if (c.text) c.status = 'draft'; await saveWork(w); logWords(words(c.text) - before); }
    $('#rw').onclick = () => rewriteSheet(w, c, ta); $('#aa2').onclick = () => prefSheet({});
    $('#mic').onclick = e => dictate(ta, e.target); $('#done').onclick = async () => { clearTimeout(tm); await save(); if (S.rec) S.rec.stop(); vChapter(wid, cid); };
    S.stack.push(async () => { clearTimeout(tm); await save(); }); S.stack.pop();
  }
}
async function askLaptop(w, c) {
  modal(`<h2>Ask the laptop</h2><p class="mut">The AI runs on your laptop, not here. Pick a request; it waits in the queue and runs the next time you sync. The answer comes back in the file your laptop makes.</p>
    <button class="btn" style="width:100%;margin:4px 0" data-j="ideas">💡 Three ideas for this chapter</button>
    <button class="btn" style="width:100%;margin:4px 0" data-j="prompt">🖼️ Image prompt for this chapter’s scene</button><button class="btn" data-a="x" style="margin-top:8px">Cancel</button>`,
    (s, close) => { s.onclick = async e => { if (e.target.dataset.a) return close(); const t = e.target.dataset.j; if (!t) return; close();
      await put('jobs', { id: uid(), type: t, created: now(), payload: t === 'ideas' ? { work_id: w.id, chapter_id: c.id, stage: 'auto' } : { work_id: w.id, kind: 'scene', text: (c.text || c.beat || w.title).slice(-1500), generator: 'sd', asset_ids: [] } });
      toast('Queued. It runs at your next sync.'); }; });
}

/* ---------- ideas inbox */
async function vIdeas() {
  setBar('Ideas'); const items = sortNew((await all('inbox')).map(i => Object.assign({ updated: i.created }, i)));
  $('#view').innerHTML = `<div class="card"><textarea id="it" placeholder="A plot twist, a name, a line of dialogue…"></textarea><div class="row" style="margin-top:8px"><button class="btn primary" id="ia">Save idea</button><button class="btn" id="im">🎤 Dictate</button></div></div>`
    + (items.length ? items.map(i => `<div class="card"><div style="${i.done ? 'opacity:.55;text-decoration:line-through' : ''}">${esc(i.text)}</div><div class="row" style="margin-top:6px"><button class="btn sm" data-d="${i.id}">${i.done ? 'Undo' : '✓ Done'}</button><button class="btn sm danger" data-x="${i.id}">Delete</button></div></div>`).join('') : '<p class="mut">Nothing yet. Ideas you save here reach your laptop at the next sync.</p>');
  $('#ia').onclick = async () => { const t = $('#it').value.trim(); if (!t) return; await put('inbox', { id: uid(), text: t.slice(0, 4000), created: now(), done: false, kind: 'idea', work_id: null }); vIdeas(); };
  $('#im').onclick = e => dictate($('#it'), e.target);
  $$('[data-d]').forEach(b => b.onclick = async () => { const i = await get('inbox', b.dataset.d); i.done = !i.done; await put('inbox', i); vIdeas(); });
  $$('[data-x]').forEach(b => b.onclick = async () => { if (await yes('Delete this idea?', 'Only deleted on this phone; a copy that already reached your laptop stays there.', 'Delete')) { await del('inbox', b.dataset.x); vIdeas(); } });
}

/* ---------- assets */
function downscale(file, max = 1024) {
  return new Promise((res, rej) => { const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.82)); };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That picture could not be read.')); }; im.src = url; });
}
const AICON = {
  all: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  character: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  setting: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  creature: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  technology: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  weapon: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  faction: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2.5.6 4 2.3 4 5"/>',
  detail: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>' };
const ASHORT = { character: 'Character', setting: 'World', creature: 'Creature', technology: 'Tech', weapon: 'Item', faction: 'Group', detail: 'Other', all: 'All' };
async function vAssets() {
  setBar('Assets'); const list = sortNew(await all('assets')), unis = await all('universes'); const f = S.afilter || 'all';
  const rows = list.filter(a => f === 'all' || a.type === f), label = f === 'all' ? 'All assets' : (TYPES.find(t => t.id === f) || {}).label || f;
  const rail = [{ id: 'all' }].concat(TYPES).map(t => `<button class="${f === t.id ? 'on' : ''}" data-f="${t.id}"><svg class="ic" viewBox="0 0 24 24">${AICON[t.id] || AICON.detail}</svg><span>${esc(ASHORT[t.id] || t.label)}</span></button>`).join('');
  $('#view').innerHTML = `<div class="split"><nav class="rail2">${rail}</nav><section class="panel"><div class="ph">${esc(label)}</div>`
    + (rows.map(a => `<div class="lrow tap" data-a="${a.id}">${a.image ? `<img class="thumb" src="${a.image}" alt="">` : '<div class="thumb"></div>'}<div class="meta"><div class="t">${esc(a.name)}</div><div class="m">${esc((TYPES.find(t => t.id === a.type) || {}).label || a.type)}${a.universe_id ? ' · ' + esc((unis.find(u => u.id === a.universe_id) || {}).name || '') : ''}</div></div></div>`).join('') || '<p class="mut">No assets here yet. Make a character, place, creature, gadget, weapon, group or plain detail, with a photo if you like.</p>')
    + '</section></div><button class="fab" id="newa" aria-label="New asset"><svg class="ic" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>';
  $$('[data-f]').forEach(b => b.onclick = () => { S.afilter = b.dataset.f; vAssets(); }); $$('[data-a]').forEach(c => c.onclick = () => nav(() => vAsset(c.dataset.a)));
  $('#newa').onclick = () => nav(() => vAsset(null));
}
async function vAsset(id) {
  const unis = await all('universes'); const a = id ? await get('assets', id) : { id: uid(), type: (S.afilter && S.afilter !== 'all') ? S.afilter : 'character', name: '', summary: '', fields: {}, notes: '', aliases: [], universe_id: null, created: now(), updated: 0, _new: true };
  setBar(id ? a.name : 'New asset', true); const T = () => TYPES.find(t => t.id === a.type) || TYPES[0];
  const draw = () => {
    $('#view').innerHTML = `<label>Type</label><select id="at" ${id ? 'disabled' : ''}>${TYPES.map(t => `<option value="${t.id}" ${t.id === a.type ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
      <label>Name</label><input type="text" id="an" value="${esc(a.name)}"><label>One-line summary</label><input type="text" id="as" value="${esc(a.summary)}">
      ${T().fields.map(fl => `<label>${esc(fl.label)}</label><textarea data-f="${fl.id}" style="min-height:60px">${esc((a.fields || {})[fl.id] || '')}</textarea>`).join('')}
      <label>Notes</label><textarea id="ano">${esc(a.notes || '')}</textarea><label>Universe</label><select id="au"><option value="">None</option>${unis.map(u => `<option value="${u.id}" ${u.id === a.universe_id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}<option value="__new">＋ New universe…</option></select>
      <label>Picture</label>${a.image ? `<img class="img" src="${a.image}" alt="" style="max-height:220px"><br>` : ''}<input type="file" id="ap" accept="image/*"><div class="mut">Take a photo or pick one. It is shrunk to fit.</div>
      <div class="row" style="margin-top:14px"><button class="btn primary" id="asv">Save</button><button class="btn" id="apr">🖼️ Image prompt</button>${id ? '<button class="btn danger" id="adl">Delete</button>' : ''}</div>`;
    $('#at').onchange = e => { collect(); a.type = e.target.value; draw(); };
    $('#ap').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { collect(); a.image = await downscale(f); a.img_changed = now(); draw(); } catch (er) { toast(er.message, true); } };
    $('#au').onchange = async e => { if (e.target.value === '__new') { collect(); const n = await ask('New universe', 'Name'); if (n) { const sty = await ask('Art style (optional)', 'e.g. soft watercolour, muted palette', '') || ''; const u = { id: uid(), name: n.slice(0, 80), description: '', art_style: sty.slice(0, 600), art_negative: '', created: now(), updated: now() }; await put('universes', u); unis.push(u); a.universe_id = u.id; } draw(); } };
    $('#asv').onclick = async () => { collect(); if (!a.name.trim()) return toast('Give it a name first.', true); a.updated = now(); delete a._new; await put('assets', a); toast('Saved'); pop(); };
    $('#apr').onclick = () => { collect(); promptBuilder(a, unis); };
    if (id) $('#adl').onclick = async () => { if (await yes('Delete this asset?', 'Only on this phone. A copy on your laptop is not touched.', 'Delete')) { await del('assets', id); pop(); } };
  };
  const collect = () => { a.name = $('#an').value.trim(); a.summary = $('#as').value.trim(); a.notes = $('#ano').value; a.fields = a.fields || {}; $$('[data-f]').forEach(t => { a.fields[t.dataset.f] = t.value; }); const u = $('#au').value; a.universe_id = u && u !== '__new' ? u : (u === '__new' ? a.universe_id : null); };
  draw();
}
function promptBuilder(a, unis) {
  const u = unis.find(x => x.id === a.universe_id) || {}, f = a.fields || {};
  const look = [a.summary, f.appearance, f.age && (a.type === 'character' ? 'age ' + f.age : ''), f.description, f.kind].filter(Boolean).join(', ').replace(/\s+/g, ' ');
  const style = u.art_style || 'consistent illustration style'; const neg = 'extra fingers, deformed hands, extra limbs, fused fingers, bad anatomy, blurry, text, watermark' + (u.art_negative ? ', ' + u.art_negative : '');
  const mk = g => g === 'midjourney' ? `${a.name}, ${look}, ${style} --no ${neg.replace(/, /g, ', ')} --ar 2:3` : g === 'natural' ? `Draw ${a.name}: ${look}. Style: ${style}. Anatomically correct hands with exactly five fingers; no text or watermark.` : `${a.name}, ${look}, ${style}, highly detailed, consistent character design\nNegative prompt: ${neg}`;
  modal(`<h2>Image prompt</h2><label>For</label><select id="pg"><option value="sd">Stable Diffusion</option><option value="midjourney">Midjourney</option><option value="natural">Plain sentence (ChatGPT, etc.)</option></select><pre class="prompt" id="pt"></pre>
    <div class="note">Built from this asset’s own details, with no AI and no internet. For a richer prompt written by your laptop’s AI, queue one from a chapter (Ask the laptop).</div><div class="row"><button class="btn primary" id="pc">Copy</button><button class="btn" data-a="x">Close</button></div>`,
    (s, close) => { const dr = () => { $('#pt', s).textContent = mk($('#pg', s).value); }; dr(); $('#pg', s).onchange = dr;
      $('#pc', s).onclick = async () => { try { await navigator.clipboard.writeText($('#pt', s).textContent); toast('Copied'); } catch (e) { toast('Press and hold the text to copy.', true); } }; s.onclick = e => { if (e.target.dataset.a) close(); }; });
}


/* ---------- live cloud writing (needs Cloud brain set up under More) */
async function cloud(body) {
  const cl = await kget('cloud', {});
  if (!cl.url || !cl.token) { const e = new Error('Set up the Cloud brain first: More, then Cloud brain.'); e.setup = true; throw e; }
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 150000);
  try {
    const r = await fetch(cl.url + '/v1/generate', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cl.token }, body: JSON.stringify(body), signal: ac.signal });
    let d = {}; try { d = await r.json(); } catch (e) { }
    if (!r.ok) throw new Error(d.error || ('The cloud answered with an error (' + r.status + ').'));
    return d;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('The cloud took too long. Wait a minute and try again.');
    if (e instanceof TypeError) throw new Error('Couldn’t reach the cloud. Check your connection. If it was asleep, wait a minute and try again.');
    throw e;
  } finally { clearTimeout(to); }
}
function working(el, what) {
  let n = 0; el.innerHTML = `<div class="note">${esc(what)}… <b id="wsec">0</b>s<br><span class="mut">The first request after a quiet spell can take about a minute while the free cloud wakes up.</span></div>`;
  const t = setInterval(() => { n++; const b = $('#wsec'); if (b) b.textContent = n; else clearInterval(t); }, 1000); return () => clearInterval(t);
}
/* ---------- Style Lab: learn how a book is written (measurements only; the book's text is never kept) */
const HUMAN = 'Sound human, not machine-written. Vary sentence length and rhythm. Prefer concrete, specific detail over vague abstraction. Let people talk in uneven, interrupted, imperfect ways, and use contractions in dialogue. Show feeling through action and subtext instead of naming it. Avoid stock phrases and clichés (a shiver ran down, little did they know, testament to, tapestry, in the realm of, heart pounding). Do not end paragraphs with a neat moral or summary line. Do not start several sentences in a row the same way. Skip filler like "suddenly". Do not group things in threes by reflex. Leave some things unsaid.';
async function styleFor(w) {
  const parts = [];
  if (w && w.tone) parts.push(w.tone);
  if (w && w.style_id) { const s = (await kget('styles', [])).find(x => x.id === w.style_id); if (s) parts.push(`Write in the manner of this measured style ("${s.name}"): ${s.guide}`); }
  if (w && w.art_style) parts.push('Visual style: ' + w.art_style);
  if (await kget('human', true)) parts.push(HUMAN);
  return parts.join('\n\n');
}
const stripHtml = h => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|h\d|li)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;|&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"').replace(/&#8217;|&rsquo;|&apos;/g, '’').replace(/&#?\w+;/g, ' ');
async function unzip(buf, want) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf); let e = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('That file is not a valid book.');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = [], dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cm = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + el + cm;
    if (!want(name)) continue;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), data = u8.subarray(start, start + csize); let bytes;
    if (method === 0) bytes = data;
    else if (method === 8) bytes = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else continue;
    out.push({ name, text: dec.decode(bytes) });
  }
  return out;
}
async function readBook(f) {
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  if (['txt', 'md', 'text'].includes(ext)) return await f.text();
  if (['html', 'htm', 'xhtml'].includes(ext)) return stripHtml(await f.text());
  if (ext === 'epub' || ext === 'docx') {
    if (!window.DecompressionStream) throw new Error('This phone’s browser is too old to open ' + ext.toUpperCase() + ' files here. Save the book as TXT, or update iOS.');
    if (ext === 'docx') { const es = await unzip(await f.arrayBuffer(), n => n === 'word/document.xml'); if (!es.length) throw new Error('Could not find the text in that DOCX.'); return stripHtml(es[0].text.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, ' ')); }
    const es = (await unzip(await f.arrayBuffer(), n => /\.(x?html?)$/i.test(n) && !/(^|\/)(nav|toc|cover|titlepage)[^/]*$/i.test(n))).sort((a, b) => a.name < b.name ? -1 : 1);
    if (!es.length) throw new Error('Could not find the text in that EPUB.'); return es.map(x => stripHtml(x.text)).join('\n');
  }
  throw new Error('PDF, MOBI and other formats can’t be read on the phone. Save the book as EPUB, DOCX or TXT first (the free Calibre app converts them), or use the laptop app’s Style Lab.');
}
function analyzeStyle(raw) {
  const t = raw.replace(/\r/g, '').replace(/[ \t ]+/g, ' '), wc = s => (s.match(/\S+/g) || []).length;
  const paras = t.split(/\n+/).map(s => s.trim()).filter(s => s.length > 1), sents = [];
  for (const p of paras) for (const s of (p.match(/[^.!?…]+(?:[.!?…]+["”’')\]]*|$)/g) || [])) { const x = s.trim(); if (x.length > 1) sents.push(x); }
  const lens = sents.map(wc).filter(n => n > 0), n = lens.length; if (n < 40) return null;
  const mean = lens.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / n), share = f => lens.filter(f).length / n;
  const toks = t.toLowerCase().match(/[a-z]+(?:['’][a-z]+)?/g) || [], total = toks.length; if (total < 800) return null;
  const rate = (re, per) => toks.filter(w => re.test(w)).length / total * per;
  const past = toks.filter(w => /^(was|were|had|did|said|went|came|looked|felt|knew|thought)$/.test(w)).length, pres = toks.filter(w => /^(is|are|am|has|does|says|goes|comes|looks|feels|knows|thinks)$/.test(w)).length;
  const first = toks.filter(w => /^(i|me|my|we|our|myself)$/.test(w)).length, third = toks.filter(w => /^(he|she|they|his|her|their|him|them)$/.test(w)).length;
  const dlg = (t.match(/["“][^"”\n]{1,500}["”]/g) || []).reduce((a, s) => a + s.length, 0) / t.length;
  const per1k = re => (t.match(re) || []).length / total * 1000, ends = c => sents.filter(s => new RegExp('\\' + c + '["”’\')\\]]*$').test(s)).length / n;
  const pl = paras.map(wc), head = toks.slice(0, 20000), cnt = {};
  const STOP = new Set(['and', 'but', 'the', 'he', 'she', 'i', 'it', 'then', 'when', 'as', 'with', 'they', 'we', 'you', 'his', 'her', 'there', 'so', 'if', 'now', 'after', 'at', 'in', 'on', 'for', 'what', 'that', 'this', 'one', 'a']);
  sents.forEach(s => { const w = (s.replace(/^["“'‘\s—-]+/, '').match(/^[A-Za-z]+/) || [''])[0].toLowerCase(); if (STOP.has(w)) cnt[w] = (cnt[w] || 0) + 1; });
  return { total, mean, sd, short: share(x => x <= 5), long: share(x => x >= 30), dlg, past: past / (past + pres + 1), first: first / (first + third + 1),
    contr: rate(/(n['’]t|['’](re|ve|ll|d|m))$/, 100), ly: rate(/^(?!(only|family|early|family|lonely|rely|reply|supply|italy|july)$).{3,}ly$/, 100),
    dash: per1k(/—|--/g), semi: per1k(/;/g), q: ends('?'), ex: ends('!'), para: pl.reduce((a, b) => a + b, 0) / pl.length, vocab: new Set(head).size / head.length,
    openers: Object.entries(cnt).filter(([, c]) => c / n >= 0.04).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]) };
}
function styleGuide(p) {
  const pc = x => Math.round(x * 100) + '%', g = [];
  g.push(`Sentences average about ${Math.round(p.mean)} words; ${p.sd > p.mean * .7 ? 'the rhythm varies a lot, mixing very short and long sentences' : p.sd > p.mean * .45 ? 'the rhythm varies moderately' : 'the rhythm is fairly even'}.` + (p.short > .22 ? ` About ${pc(p.short)} are very short (5 words or fewer), used for punch.` : '') + (p.long > .08 ? ` Roughly ${pc(p.long)} run past 30 words.` : ''));
  g.push(p.dlg > .35 ? `Dialogue-heavy (about ${pc(p.dlg)} of the text is speech).` : p.dlg > .12 ? `Balances dialogue (${pc(p.dlg)}) with narration.` : `Mostly narration with little dialogue (${pc(p.dlg)}).`);
  g.push(`${p.first > .6 ? 'First-person' : 'Third-person'} narration, ${p.past > .75 ? 'past tense' : p.past < .35 ? 'present tense' : 'mostly past tense'}.`);
  g.push(p.contr > 2.5 ? 'Casual and conversational, with frequent contractions.' : p.contr > 1 ? 'Natural register with contractions in moderation.' : 'Formal register with few contractions.');
  if (p.ly > 1.2) g.push('Uses many -ly adverbs.'); else if (p.ly < .4) g.push('Avoids -ly adverbs and leans on strong verbs.');
  const pu = []; if (p.dash > 6) pu.push('dashes'); if (p.semi > 4) pu.push('semicolons'); if (p.q > .06) pu.push('frequent questions'); if (p.ex > .04) pu.push('exclamations'); if (pu.length) g.push('Punctuation habits: ' + pu.join(', ') + '.');
  g.push(p.para < 35 ? 'Short paragraphs.' : p.para > 90 ? 'Long, dense paragraphs.' : 'Medium-length paragraphs.');
  g.push(p.vocab > .30 ? 'Rich, varied vocabulary.' : p.vocab < .2 ? 'Plain, everyday vocabulary.' : 'Moderately varied vocabulary.');
  if (p.openers.length) g.push(`Often opens sentences with: ${p.openers.join(', ')}.`);
  g.push('Imitate this rhythm and voice only. Never reuse its sentences, names or plot.');
  return g.join(' ');
}
async function vLab() {
  setBar('Style Lab', true); const st = await kget('styles', []), hum = await kget('human', true);
  $('#view').innerHTML = `<div class="card"><h3>Teach Pocket a writing style</h3><p class="mut">Pick a book you love (EPUB, DOCX, TXT or HTML). Pocket reads it on this phone and measures how it is written: rhythm, dialogue, voice and word choice. <b>It keeps only those measurements, never the book’s text.</b> The AI then follows that style for your own, original story.</p>
    <label>Name this style (optional)</label><input type="text" id="lnm" placeholder="e.g. Gritty detective"><label>Book file</label><input type="file" id="lbk" accept=".epub,.docx,.txt,.md,.html,.htm"><div id="lmsg" class="mut" style="margin-top:8px"></div></div>
    <div class="card"><label style="display:flex;gap:10px;align-items:center;margin:0;color:var(--ink);font-size:16px"><input type="checkbox" id="hum" ${hum ? 'checked' : ''}> Sound more human</label><p class="mut">Adds guidance that steers the AI away from stock phrases, tidy summaries and robotic rhythm. It applies to every story.</p></div>
    <h3>Your styles (${st.length})</h3>` + (st.map(s => `<div class="card"><h3>${esc(s.name)}</h3><div class="mut">From ${esc(s.book)} · ${s.words.toLocaleString()} words read</div><div class="mut" style="margin-top:6px">${esc(s.guide)}</div><div class="row" style="margin-top:8px"><button class="btn sm" data-lr="${s.id}">Rename</button><button class="btn sm danger" data-lx="${s.id}">Delete</button></div></div>`).join('') || '<p class="mut">None yet. Add a book above.</p>')
    + '<p class="mut">To use a style, open a story and tap <b>Learned style</b>. Styles stay on this phone.</p>';
  $('#hum').onchange = e => kset('human', e.target.checked);
  $('#lbk').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const msg = $('#lmsg'); msg.textContent = 'Reading ' + f.name + '…';
    try {
      let text = await readBook(f); if (text.length > 1300000) { const a = Math.floor(text.length * .05); text = text.slice(a, a + 1200000); }
      msg.textContent = 'Measuring the style…'; await new Promise(r => setTimeout(r, 30));
      const p = analyzeStyle(text); if (!p) throw new Error('That file has too little text to learn from. It needs at least a few pages.');
      st.push({ id: uid(), name: ($('#lnm').value.trim() || f.name.replace(/\.[^.]+$/, '')).slice(0, 60), book: f.name.slice(0, 80), words: p.total, guide: styleGuide(p), added: now() });
      await kset('styles', st); toast('Style learned'); vLab();
    } catch (er) { msg.innerHTML = '<span class="bad">' + esc(er.message || 'Could not read that file.') + '</span>'; }
  };
  $$('[data-lr]').forEach(b => b.onclick = async () => { const s = st.find(x => x.id === b.dataset.lr), t = await ask('Rename style', 'Name', s.name); if (t) { s.name = t.slice(0, 60); await kset('styles', st); vLab(); } });
  $$('[data-lx]').forEach(b => b.onclick = async () => { if (!await yes('Delete this style?', 'Stories using it go back to no learned style.', 'Delete')) return; await kset('styles', st.filter(x => x.id !== b.dataset.lx)); vLab(); });
}
async function buildCtx(w, c, castIds) {
  const idx = c ? w.chapters.indexOf(c) : w.chapters.length, all_ = await all('assets'), ids = castIds || w.links || [];
  return { style: await styleFor(w), bible: w.bible || w.request || '',
    summary: w.chapters.slice(0, Math.max(0, idx)).map((x, i) => `Ch ${i + 1} ${x.title}: ${x.summary || (x.text || '').slice(0, 400)}`).join('\n'),
    recent: c ? (c.text || '').slice(-3000) : '',
    assets: all_.filter(a => ids.indexOf(a.id) >= 0).map(a => `${a.name} (${a.type}): ${a.summary || ''} ${(a.fields && a.fields.appearance) || ''}`.trim()).join('\n').slice(0, 1500) };
}
function viaText(d) { return d.switched ? `${d.provider} (after ${(d.tried || []).map(t => t.name).join(', ')} failed)` : d.provider; }
function splitIdeas(t) { const x = String(t || '').replace(/\s+/g, ' ').trim(), m = x.match(/\d[.)]\s.+?(?=\s\d[.)]\s|$)/g); return m && m.length >= 2 ? m.map(s => s.replace(/^\d[.)]\s/, '').trim()) : (x ? [x] : []); }
const goSetup = () => { $('#modal').hidden = true; $('#modal').innerHTML = ''; show('settings'); };
function errBox(el, e) { el.innerHTML = `<div class="note bad">${esc(e.message)}</div>${e.setup ? '<button class="btn primary" id="gs">Open settings</button>' : ''}`; if (e.setup) $('#gs').onclick = goSetup; }

async function writeSheet(w, c, preset) {
  const assets = await all('assets'), linked = new Set(w.links || []);
  modal(`<h2>✨ Write next</h2><label>Steer it (optional)</label><textarea id="ws" placeholder="e.g. a tense argument, end on a surprise">${esc(preset || '')}</textarea>
    <label>Length</label><select id="wl"><option value="450">Short (about 250 words)</option><option value="800" selected>Medium (about 450 words)</option><option value="1400">Long (about 800 words)</option></select>
    ${assets.length ? `<label>Characters, places and things to include</label><div id="wc">${assets.slice(0, 14).map(a => `<label style="display:flex;gap:8px;align-items:center;margin:2px 0;color:var(--ink);font-size:15px"><input type="checkbox" value="${a.id}" ${linked.has(a.id) ? 'checked' : ''}> ${esc(a.name)} <span class="mut">${esc(a.type)}</span></label>`).join('')}</div>` : ''}
    <div class="row" style="margin-top:12px"><button class="btn primary" id="wg">Write</button><button class="btn" data-a="x">Close</button></div><div id="wo" style="margin-top:10px"></div>`,
    (sh, close) => {
      let last = '';
      const go = async () => {
        const out = $('#wo', sh), stop = working(out, 'Writing'); $('#wg', sh).disabled = true;
        try {
          const steer = $('#ws', sh).value.trim(), len = parseInt($('#wl', sh).value, 10), cast = $$('#wc input:checked', sh).map(x => x.value);
          const prompt = `Write the next scene of this story, about ${Math.round(len / 1.8)} words. Write only story prose: no headings, notes or commentary. Continue naturally from the latest text.` + (steer ? `\nDirection for this scene: ${steer}` : '');
          const d = await cloud({ prompt, context: await buildCtx(w, c, cast), max_tokens: len }); stop(); last = (d.text || '').trim();
          out.innerHTML = `<div class="mut">Written by ${esc(viaText(d))}</div><div class="read" style="margin:8px 0">${last.split(/\n+/).map(p => '<p>' + esc(p) + '</p>').join('')}</div><div class="row"><button class="btn primary" id="wk">Keep</button><button class="btn" id="wt">Try again</button><button class="btn" id="wd">Discard</button></div>`;
          $('#wk', sh).onclick = async () => { c.versions = c.versions || []; if (c.text) c.versions.unshift({ at: now(), text: c.text, label: 'before Write next' }); c.versions = c.versions.slice(0, 5); c.text = (c.text ? c.text.replace(/\s+$/, '') + '\n\n' : '') + last; c.updated = now(); c.status = 'draft'; await saveWork(w); close(); toast('Added to the chapter'); vChapter(w.id, c.id); };
          $('#wt', sh).onclick = go; $('#wd', sh).onclick = () => { out.innerHTML = ''; $('#wg', sh).disabled = false; };
        } catch (e) { stop(); errBox(out, e); }
        $('#wg', sh).disabled = false;
      };
      $('#wg', sh).onclick = go; sh.addEventListener('click', e => { if (e.target.dataset && e.target.dataset.a) close(); });
    });
}
async function ideasSheet(w, c) {
  modal(`<h2>💡 Ideas</h2><p class="mut">Three ideas for what could happen next, from the cloud AI.</p><div class="row"><button class="btn primary" id="ig">Get ideas</button><button class="btn" data-a="x">Close</button></div><div id="io" style="margin-top:10px"></div>`,
    (sh, close) => {
      const go = async () => {
        const out = $('#io', sh), stop = working(out, 'Thinking'); $('#ig', sh).disabled = true;
        try {
          const d = await cloud({ prompt: 'Give exactly three short, specific ideas for what could happen next or how to improve this chapter. Number them 1., 2., 3. One or two sentences each. No preamble.', context: await buildCtx(w, c), max_tokens: 500 }); stop();
          const items = splitIdeas(d.text);
          out.innerHTML = `<div class="mut">From ${esc(viaText(d))}</div>` + items.map((t, i) => `<div class="card"><div>${esc(t)}</div><div class="row" style="margin-top:6px"><button class="btn sm primary" data-use="${i}">Use as direction</button><button class="btn sm" data-keep="${i}">Save to ideas</button></div></div>`).join('') + '<button class="btn" id="ia2">Different ideas</button>';
          $('#ia2', sh).onclick = go;
          $$('[data-use]', sh).forEach(b => b.onclick = () => { close(); writeSheet(w, c, items[b.dataset.use]); });
          $$('[data-keep]', sh).forEach(b => b.onclick = async () => { await put('inbox', { id: uid(), text: items[b.dataset.keep], created: now(), done: false, kind: 'idea', work_id: w.id }); b.disabled = true; toast('Saved to Ideas'); });
        } catch (e) { stop(); errBox(out, e); }
        $('#ig', sh).disabled = false;
      };
      $('#ig', sh).onclick = go; sh.addEventListener('click', e => { if (e.target.dataset && e.target.dataset.a) close(); });
    });
}
function surprise() {
  modal(`<h2>🎲 Surprise me</h2><p class="mut">The cloud AI invents a story and writes the opening. You can then keep writing it.</p><label>A mood or genre (optional)</label><input type="text" id="sh" placeholder="e.g. eerie sea mystery, cozy fantasy, heist">
    <div class="row" style="margin-top:12px"><button class="btn primary" id="sg">Surprise me</button><button class="btn" data-a="x">Cancel</button></div><div id="so" style="margin-top:10px"></div>`,
    (sh, close) => {
      sh.addEventListener('click', e => { if (e.target.dataset && e.target.dataset.a) close(); });
      $('#sg', sh).onclick = async () => {
        const out = $('#so', sh), stop = working(out, 'Inventing a story'); $('#sg', sh).disabled = true;
        try {
          const hint = $('#sh', sh).value.trim();
          const d = await cloud({ prompt: `Invent an original, gripping story${hint ? ' in this spirit: ' + hint : ''}. Reply in exactly this format and nothing else:\nTITLE: <a title>\nPREMISE: <two sentences>\nTONE: <a few words>\nOPENING:\n<about 400 words of story prose that opens the story>`, context: { style: await styleFor(null) }, max_tokens: 1400 }); stop();
          const t = d.text || '', g = re => { const m = t.match(re); return m ? m[1].trim() : ''; };
          const title = g(/TITLE:\s*(.+)/) || 'Untitled surprise', premise = g(/PREMISE:\s*([\s\S]*?)\n\s*(?:TONE:|OPENING:)/), tone = g(/TONE:\s*(.+)/), opening = g(/OPENING:\s*([\s\S]*)$/) || t;
          const w = { id: uid(), title: title.replace(/^["“*#\s]+|["”*\s]+$/g, '').slice(0, 200), type: 'story', status: 'draft', genres: [], request: premise, tone: tone, bible: premise, format: 'prose', art_style: '', art_negative: '', created: now(), updated: now(), links: [],
            chapters: [{ id: uid(), title: 'Chapter 1', beat: '', text: opening, summary: '', status: 'draft', updated: now() }] };
          await put('works', w); close(); toast('New story: ' + w.title); nav(() => vWork(w.id));
        } catch (e) { stop(); errBox(out, e); }
        $('#sg', sh).disabled = false;
      };
    });
}

/* ---------- sync */
function stripWork(w) { return { id: w.id, title: w.title, type: w.type, status: w.status, genres: w.genres || [], request: w.request || '', tone: w.tone || '', bible: w.bible || '', format: w.format || 'prose', art_style: w.art_style || '', art_negative: w.art_negative || '', created: w.created, updated: w.updated, links: w.links || [],
  chapters: w.chapters.map(c => ({ id: c.id, title: c.title, beat: c.beat || '', text: c.text || '', summary: c.summary || '', status: c.status, updated: c.updated })) }; }
async function buildBundle() {
  const last = await kget('last_sync', 0); const works = (await all('works')).filter(w => (w.updated || 0) > last).map(stripWork);
  const as = (await all('assets')).filter(a => (a.updated || 0) > last).map(a => { const o = { id: a.id, type: a.type, name: a.name, summary: a.summary, aliases: a.aliases || [], fields: a.fields || {}, notes: a.notes || '', universe_id: a.universe_id || null, updated: a.updated, created: a.created };
    if (a.image && (a.img_changed || 0) > last) { if (a.fromLaptop) o.new_images = [a.image]; else o.image = a.image; } return o; });
  const unis = (await all('universes')).filter(u => (u.updated || u.created || 0) > last);
  return { v: 1, device: 'phone', made: now(), last_sync: last, works, assets: as, universes: unis, inbox: await all('inbox'), jobs: await all('jobs'), ack: await kget('acks', []) };
}
async function backupLocal(reason) {
  const dump = { works: await all('works'), assets: await all('assets'), universes: await all('universes'), inbox: await all('inbox') };
  await put('backups', { id: uid(), at: now(), reason, data: JSON.stringify(dump) });
  const bs = (await all('backups')).sort((x, y) => y.at - x.at); for (const b of bs.slice(3)) await del('backups', b.id);
}
async function applyLaptop(snap) {
  if (!snap || snap.v !== 1) throw new Error('That isn’t a Storyteller laptop file.');
  await backupLocal('before-sync'); const base = await kget('last_sync', 0); const rep = { works: 0, chapters: 0, assets: 0, conflicts: 0, results: 0 };
  for (const u of snap.universes || []) { const cur = await get('universes', u.id); if (!cur || (u.updated || u.created || 0) > (cur.updated || cur.created || 0)) await put('universes', u); }
  for (const a of snap.assets || []) { const cur = await get('assets', a.id); if (!cur || (a.updated || 0) > (cur.updated || 0)) { const n = Object.assign({}, a, { fromLaptop: true });
      if (cur && cur.image && !a.image) { n.image = cur.image; n.img_changed = cur.img_changed; } else if (a.image) { n.img_changed = 0; } await put('assets', n); rep.assets++; } }
  for (const lw of snap.works || []) { const cur = await get('works', lw.id);
    if (!cur) { await put('works', lw); rep.works++; continue; } let ch = false;
    for (const lc of lw.chapters || []) { const pc = cur.chapters.find(x => x.id === lc.id);
      if (!pc) { cur.chapters.push(lc); rep.chapters++; ch = true; continue; }
      if ((pc.text || '').trim() === (lc.text || '').trim()) continue;
      const phone = (pc.updated || 0) > base, desk = (lc.updated || 0) > base;
      if (desk && phone) { rep.conflicts++; pc.versions = pc.versions || []; const loser = (lc.updated || 0) >= (pc.updated || 0) ? { text: pc.text, label: 'phone' } : { text: lc.text, label: 'laptop' };
        pc.versions.unshift({ at: now(), text: loser.text, label: '★ ' + loser.label + ' copy kept aside at sync' }); if ((lc.updated || 0) >= (pc.updated || 0)) { pc.text = lc.text; pc.updated = lc.updated; } ch = true; }
      else if (desk) { pc.versions = pc.versions || []; pc.versions.unshift({ at: now(), text: pc.text, label: 'before laptop sync' }); pc.versions = pc.versions.slice(0, 5); pc.text = lc.text; pc.updated = lc.updated; rep.chapters++; ch = true; } }
    for (const k of ['title', 'bible', 'tone', 'request', 'art_style', 'art_negative']) if ((lw.updated || 0) > base && (lw.updated || 0) >= (cur.updated || 0) && lw[k] != null && lw[k] !== cur[k] && !((cur.updated || 0) > base)) { cur[k] = lw[k]; ch = true; }
    if (ch) { await put('works', cur); rep.works++; } }
  const have = new Set((await all('inbox')).map(i => i.id)); for (const i of snap.inbox || []) { const cur = await get('inbox', i.id); if (!cur) await put('inbox', i); else if (i.done && !cur.done) { cur.done = true; await put('inbox', cur); } }
  const acks = new Set(await kget('acks', []));
  for (const r of snap.results || []) { await put('results', { id: r.job_id, job_id: r.job_id, type: r.type, ok: r.ok, data: r.data || null, error: r.error || '', done: r.done }); acks.add(r.job_id); await del('jobs', r.job_id); rep.results++; }
  await kset('acks', Array.from(acks).slice(-200)); await kset('last_sync', snap.made || now()); return rep;
}
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
async function vSync() {
  setBar('Sync'); const last = await kget('last_sync', 0), cloud = await kget('cloud', {}), jobs = await all('jobs'), res = sortNew((await all('results')).map(r => Object.assign({ updated: r.done }, r)));
  $('#view').innerHTML = `<div class="card"><h3>How syncing works</h3><p class="mut">Your phone and laptop swap one encrypted file, using a passphrase only you know. Nothing goes through a server. Nothing is deleted by a sync, and a backup is made first.</p>
    <div class="mut">Last synced: ${last ? new Date(last * 1000).toLocaleString() : 'never'}</div></div>
    ${Bundle.available() ? '' : '<div class="note bad">Encryption needs a secure page. Open Pocket from its https address (or localhost), not plain http.</div>'}
    <label>Passphrase (8+ characters, same on both)</label><input type="password" id="pw" autocomplete="off">
    <div class="card" style="margin-top:12px"><h3>1. Send to laptop</h3><p class="mut">Makes a file with your new writing, ideas, assets and requests.</p><button class="btn primary" id="snd">Make the file</button></div>
    <div class="card"><h3>2. Open a file from the laptop</h3><p class="mut">Choose the .stpocket file your laptop made.</p><input type="file" id="rcv"></div><div id="srep"></div>
    <h3>Requests for the laptop (${jobs.length} waiting)</h3>${jobs.map(j => `<div class="card row sp"><span>${esc(j.type)}</span><button class="btn sm danger" data-jx="${j.id}">Cancel</button></div>`).join('') || '<p class="mut">None. Ask from inside a chapter.</p>'}
    ${jobs.length && cloud.url ? `<button class="btn" id="cj">☁️ Run these in the cloud now</button><p class="mut">Sends the request text to ${esc(cloud.url)}.</p>` : ''}
    <h3>Answers from the laptop</h3>${res.map(r => `<div class="card"><b>${esc(r.type)}</b> ${r.ok ? '' : '<span class="bad">failed: ' + esc(r.error) + '</span>'}${r.ok ? `${r.via ? '<div class="mut">Answered by ' + esc(r.via) + '</div>' : ''}<div>${renderResult(r)}</div>` : ''}</div>`).join('') || '<p class="mut">Nothing yet.</p>'}`;
  $$('[data-jx]').forEach(b => b.onclick = async () => { await del('jobs', b.dataset.jx); vSync(); });
  $$('[data-si]').forEach(b => b.onclick = async () => { await put('inbox', { id: uid(), text: b.dataset.si, created: now(), done: false, kind: 'idea', work_id: null }); b.disabled = true; toast('Saved to Ideas'); });
  $$('[data-rc]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.rc); toast('Copied'); } catch (e) { toast('Press and hold to copy.', true); } });
  if ($('#cj')) $('#cj').onclick = () => runCloud(jobs, cloud);
  $('#snd').onclick = async e => { const pw = $('#pw').value; e.target.disabled = true; try { const text = await Bundle.encrypt(await buildBundle(), pw); const d = new Date(), p = n => ('0' + n).slice(-2); const name = `Storyteller-from-phone-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.stpocket`;
      let shared = false; try { const f = new File([text], name, { type: 'application/json' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'Storyteller sync file' }); shared = true; } } catch (er) { if (er && er.name === 'AbortError') shared = true; }
      if (!shared) download(name, text); $('#srep').innerHTML = '<div class="note">File ready. Send it to your laptop, then open it in Storyteller (Settings → Phone sync).</div>'; } catch (er) { toast(er.message, true); } e.target.disabled = false; };
  $('#rcv').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const snap = await Bundle.decrypt(await f.text(), $('#pw').value); const r = await applyLaptop(snap);
      toast('Synced'); await vSync(); $('#srep').innerHTML = `<div class="note ok">From the laptop: ${r.works} stories, ${r.chapters} chapters, ${r.assets} assets, ${r.results} answers.${r.conflicts ? ` ${r.conflicts} chapter(s) were edited on both; the newer text was kept and the other copy saved in that chapter’s history.` : ''} A backup was made first.</div>`; } catch (er) { toast(er.message, true); } e.target.value = ''; };
}
async function runCloud(jobs, cl) {
  if (!await yes('Send to the cloud?', 'The text of each waiting request will be sent to ' + cl.url + '. Continue?', 'Send')) return;
  let n = 0;
  for (const j of jobs) {
    try {
      const w = await get('works', j.payload.work_id), c = w && w.chapters.find(x => x.id === j.payload.chapter_id);
      const idx = w && c ? w.chapters.indexOf(c) : -1;
      const ctx = w ? { style: await styleFor(w), bible: w.bible || w.request || '',
        summary: w.chapters.slice(0, Math.max(0, idx)).map((x, i) => `Ch ${i + 1} ${x.title}: ${x.summary || (x.text || '').slice(0, 300)}`).join('\n'),
        recent: c ? (c.text || '').slice(-3000) : '', assets: (await all('assets')).filter(a => (w.links || []).indexOf(a.id) >= 0).map(a => `${a.name} (${a.type}): ${a.summary || ''}`).join('\n').slice(0, 1500) } : {};
      const prompt = j.type === 'ideas' ? 'Give exactly three short, specific ideas to improve or continue this chapter. Number them.'
        : `Write one precise image-generation prompt for this scene, then a line starting "Negative:" with things to avoid (extra fingers, bad anatomy):\n${(j.payload.text || '').slice(0, 3000)}`;
      const r = await fetch(cl.url + '/v1/generate', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cl.token }, body: JSON.stringify({ prompt, context: ctx, max_tokens: 500 }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Cloud error');
      const via = d.switched ? `${d.provider} (switched from ${(d.tried || []).map(t => t.name).join(', ')})` : d.provider;
      const data = j.type === 'ideas' ? { suggestions: [{ title: 'Cloud ideas', body: d.text }] } : { prompt: d.text.split(/\nNegative:/)[0], negative: (d.text.split(/\nNegative:/)[1] || '').trim() };
      await put('results', { id: j.id, job_id: j.id, type: j.type, ok: true, data, via, done: now() }); await del('jobs', j.id); n++;
    } catch (e) { toast('Cloud: ' + e.message, true); break; }
  }
  if (n) toast(n + ' answered'); vSync();
}
function renderResult(r) {
  const d = r.data; if (!d) return '<span class="mut">Done.</span>';
  if (r.type === 'ideas' && Array.isArray(d.suggestions || d)) return (d.suggestions || d).map(s => { const txt = s.body || s.idea || s.text || (typeof s === 'string' ? s : ''); return splitIdeas(txt).map(i => `<div class="card"><div>${esc(i)}</div><button class="btn sm" data-si="${esc(i)}" style="margin-top:6px">Save to ideas</button></div>`).join(''); }).join('');
  if (r.type === 'prompt') { const t = d.prompt || ''; return `<pre class="prompt">${esc(t)}</pre>${d.negative ? '<div class="mut">Negative: ' + esc(d.negative) + '</div>' : ''}<button class="btn sm" data-rc="${esc(t)}">Copy</button>`; }
  if (r.type === 'surprise') return `<p>New story on the laptop: <b>${esc(d.title || '')}</b>. Sync again from the laptop to read it here.</p>`;
  return '<pre class="prompt">' + esc(JSON.stringify(d, null, 1)) + '</pre>';
}

/* ---------- settings */
async function vSettings() {
  setBar('More'); const wk = await all('works'); const bs = (await all('backups')).sort((x, y) => y.at - x.at); const th = await kget('theme', 'auto'), cl = await kget('cloud', {});
  $('#view').innerHTML = `<div class="card prof"><div class="row"><div class="av">${BOOK}</div><div class="meta"><div class="t">Storyteller Pocket</div><div class="m">${wk.length} stor${wk.length === 1 ? 'y' : 'ies'} · ${wk.reduce((n, x) => n + words(x.chapters.map(c => c.text).join(' ')), 0).toLocaleString()} words</div></div></div><div class="row sp" style="margin-top:18px"><span class="mut">Version 1.9.3</span><button class="btn light sm" id="gosync">Sync</button></div></div>
    <div class="sec">Writing</div>
    <div class="mrow tap" id="lab"><svg class="ic" viewBox="0 0 24 24"><path d="M4 19.5V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2"/><path d="M9 8h6M9 12h4"/></svg><span>Style Lab</span>${CHEV}</div>
    <div class="mrow tap" id="gl"><svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 12h.01"/></svg><span>Writing goal</span>${CHEV}</div>
    <div class="mrow tap" id="tx"><svg class="ic" viewBox="0 0 24 24"><path d="M4 20 10 4l6 16M6.5 14h7M17 20l3-8 3 8"/></svg><span>Reading and text</span>${CHEV}</div>
    <div class="mrow tap" id="vc"><svg class="ic" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span>Reading voice</span>${CHEV}</div>
    <div class="mrow tap" id="upd"><svg class="ic" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5"/></svg><span>Check for updates</span>${CHEV}</div>
    <div class="sec">Your data</div>
    <div class="mrow tap" id="bku"><svg class="ic" viewBox="0 0 24 24"><path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1 0 8z"/></svg><span>Back up and restore</span>${CHEV}</div>
    <div class="sec">Settings</div>
    <div class="card"><h3>Look</h3><label>Theme</label><select id="th">${['auto', 'light', 'dark'].map(x => `<option ${x === th ? 'selected' : ''}>${x}</option>`).join('')}</select><label>Reading voice speed</label><select id="rt">${[0.8, 1, 1.2, 1.5].map(x => `<option ${x === S.rate ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
    <div class="card"><h3>Install on your home screen</h3><p class="mut">iPhone: Safari → Share → <b>Add to Home Screen</b>. Android: Chrome menu → <b>Install app</b>. After that it opens like a normal app, with no internet needed.</p><button class="btn" id="pst">Ask the phone to keep my data safe</button><div class="mut" id="pstn"></div></div>
    <div class="card"><h3>Safety copies</h3><p class="mut">A copy is made automatically before each sync (last 3 are kept).</p>${bs.map(b => `<div class="row sp"><span class="mut">${new Date(b.at * 1000).toLocaleString()} · ${esc(b.reason)}</span><button class="btn sm" data-rs="${b.id}">Restore</button></div>`).join('') || '<span class="mut">None yet.</span>'}<button class="btn" id="bk" style="margin-top:8px">Make a copy now</button></div>
    <div class="card"><h3>Cloud brain (optional)</h3><p class="mut">Off by default. If you have a Storyteller Cloud account, requests can run there when your laptop is off. <b>That sends the text of the request (for ideas, the chapter’s recent text) to that server.</b> Nothing is sent unless you press the button on the Sync page.</p><label>Server address (https)</label><input type="text" id="cu" value="${esc(cl.url || '')}" placeholder="https://…"><label>Access token</label><input type="password" id="ct" value="${esc(cl.token || '')}" autocomplete="off"><button class="btn" id="cs" style="margin-top:8px">Save</button></div>
    <div class="card"><h3>About</h3><p class="mut">Storyteller Pocket v1.9.3. Your stories live only in this browser on this phone. No account, no tracking. It only goes online if you set up the Cloud brain. Clearing site data erases it, so sync regularly.<br><br>AI writing happens on your laptop. This app can queue requests for it, which run at your next sync.</p></div>`;
  $('#lab').onclick = () => nav(vLab); $('#gl').onclick = goalSheet; $('#tx').onclick = () => prefSheet({ reader: true }); $('#vc').onclick = voiceSheet; $('#upd').onclick = updateSheet; $('#bku').onclick = backupSheet;
  $('#gosync').onclick = () => show('sync');
  $('#th').onchange = async e => { await kset('theme', e.target.value); applyTheme(e.target.value); }; $('#rt').onchange = e => { S.rate = parseFloat(e.target.value); kset('rate', S.rate); };
  $('#pst').onclick = async () => { const ok = navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; $('#pstn').textContent = ok ? 'Done: the phone won’t clear this app’s data when space runs low.' : 'The phone didn’t grant it. Installing to the home screen usually helps.'; };
  $('#cs').onclick = async () => { const u = $('#cu').value.trim().replace(/\/+$/, ''); if (u && !/^https:\/\//.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(u)) return toast('The address must start with https://', true); await kset('cloud', { url: u, token: $('#ct').value.trim() }); toast('Saved'); };
  $('#bk').onclick = async () => { await backupLocal('manual'); toast('Copy saved'); vSettings(); };
  $$('[data-rs]').forEach(b => b.onclick = async () => { if (!await yes('Restore this copy?', 'Your current data is saved as another copy first.', 'Restore')) return; const b0 = await get('backups', b.dataset.rs); await backupLocal('before-restore'); const d = JSON.parse(b0.data);
    for (const n of ['works', 'assets', 'universes', 'inbox']) for (const o of d[n] || []) await put(n, o); toast('Restored'); vSettings(); });
}
function applyTheme(t) { if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t); }

/* ---------- 1.9: fonts, reading mode, goals, resume, rewrite, checks, recaps, export, covers, backup */
const FONTS = [
  ['ny', 'New York', "ui-serif,'New York',Georgia,serif"], ['georgia', 'Georgia', "Georgia,serif"], ['palatino', 'Palatino', "Palatino,'Palatino Linotype',serif"],
  ['charter', 'Charter', "Charter,'Bitstream Charter',Georgia,serif"], ['iowan', 'Iowan Old Style', "'Iowan Old Style',Georgia,serif"], ['baskerville', 'Baskerville', "Baskerville,'Baskerville Old Face',Georgia,serif"],
  ['times', 'Times', "'Times New Roman',Times,serif"], ['sf', 'San Francisco', "-apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui,sans-serif"], ['avenir', 'Avenir Next', "'Avenir Next',Avenir,sans-serif"],
  ['helv', 'Helvetica Neue', "'Helvetica Neue',Helvetica,Arial,sans-serif"], ['verdana', 'Verdana', "Verdana,Geneva,sans-serif"], ['rounded', 'Rounded', "ui-rounded,'SF Pro Rounded','Avenir Next Rounded',sans-serif"],
  ['courier', 'Typewriter', "'Courier New',Courier,monospace"]];
const MODES = [['scroll', 'Scroll', 'Move through the text by scrolling, like a web page.'], ['swipe', 'Swipe pages', 'Real pages. Swipe left or right to turn.'], ['tap', 'Tap pages', 'Real pages. Tap the left or right edge to turn.'], ['auto', 'Auto-scroll', 'The text moves by itself. Tap to pause.']];
const RTHEMES = [['auto', 'Auto'], ['paper', 'Paper'], ['sepia', 'Sepia'], ['night', 'Night'], ['black', 'Black']];
const SPEEDS = [15, 30, 50, 80, 120], SPNAME = ['Slow', 'Gentle', 'Medium', 'Fast', 'Very fast'];
const P = { font: 'ny', lh: 1.8, mode: 'scroll', rtheme: 'auto', speed: 1, anim: true };
const RS = { sleep: 0, t: 0 };
async function loadPrefs() { Object.assign(P, await kget('prefs', {})); VOICE = await kget('voice', null); applyType(); }
const savePrefs = () => kset('prefs', P);
function applyType() { const f = FONTS.find(x => x[0] === P.font) || FONTS[0], r = document.documentElement.style; r.setProperty('--rf', f[2]); r.setProperty('--lh', P.lh); r.setProperty('--fs', S.size + 'px'); }
function setSleep(min) { clearTimeout(RS.t); RS.sleep = min; if (min) RS.t = setTimeout(() => { stopSpeak(); RS.sleep = 0; document.dispatchEvent(new Event('rd-sleep')); toast('Sleep timer finished'); }, min * 60000); }

/* text and reading options sheet (fonts, size, spacing; in the reader also page movement, theme, sleep timer) */
function prefSheet(o) {
  o = o || {};
  const chip = (on, attr, v, label) => `<button class="chip ${on ? 'on' : ''}" ${attr}="${v}">${label}</button>`;
  const body = () => (o.reader ? `<label>Page movement</label><div class="modes">${MODES.map(m => `<button class="mopt ${P.mode === m[0] ? 'on' : ''}" data-md="${m[0]}"><b>${m[1]}</b><span>${m[2]}</span></button>`).join('')}</div>`
      + (P.mode === 'swipe' || P.mode === 'tap' ? `<label>Page turn</label><div class="row">${chip(P.anim, 'data-an', 1, 'Slide')}${chip(!P.anim, 'data-an', 0, 'Instant')}</div>` : '')
      + (P.mode === 'auto' ? `<label>Scroll speed</label><div class="row">${SPNAME.map((n, i) => chip(P.speed === i, 'data-sp', i, n)).join('')}</div>` : '') : '')
    + `<label>Font</label><div class="fonts">${FONTS.map(f => `<button class="fopt ${P.font === f[0] ? 'on' : ''}" data-ft="${f[0]}" style="font-family:${f[2]}">${f[1]}</button>`).join('')}</div>`
    + `<label>Size</label><div class="row"><button class="btn sm" data-sz="-1">A−</button><b style="min-width:34px;text-align:center">${S.size}</b><button class="btn sm" data-sz="1">A+</button></div>`
    + `<label>Line spacing</label><div class="row">${[['1.5', 'Tight'], ['1.8', 'Normal'], ['2', 'Relaxed'], ['2.2', 'Airy']].map(a => chip(String(P.lh) === a[0], 'data-lh', a[0], a[1])).join('')}</div>`
    + (o.reader ? `<label>Page colour</label><div class="row">${RTHEMES.map(t => chip(P.rtheme === t[0], 'data-rt', t[0], t[1])).join('')}</div><label>Sleep timer (stops read-aloud and auto-scroll)</label><div class="row">${[[0, 'Off'], [15, '15 min'], [30, '30 min'], [60, '60 min']].map(t => chip(RS.sleep === t[0], 'data-sl', t[0], t[1])).join('')}</div>` : '')
    + `<div class="read prev"><p>The lamp had burned for forty years. Tonight it flickered, and the sea seemed to listen.</p></div><button class="btn primary" data-a="x" style="width:100%">Done</button>`;
  modal(`<h2>${o.reader ? 'Reading options' : 'Text'}</h2><div id="pf"></div>`, (sh, close) => {
    const draw = () => { const sc = sh.scrollTop; $('#pf', sh).innerHTML = body(); sh.scrollTop = sc; }; draw();
    sh.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.a === 'x') return close();
      if (d.ft) P.font = d.ft; else if (d.lh) P.lh = parseFloat(d.lh); else if (d.sz) { S.size = Math.max(13, Math.min(34, S.size + parseInt(d.sz, 10))); await kset('size', S.size); }
      else if (d.md) P.mode = d.md; else if (d.rt) P.rtheme = d.rt; else if (d.an) P.anim = d.an === '1'; else if (d.sp) P.speed = parseInt(d.sp, 10); else if (d.sl !== undefined) setSleep(parseInt(d.sl, 10)); else return;
      applyType(); await savePrefs(); draw(); if (o.after) o.after(d);
    };
  });
}

/* ---------- reading mode */
function openReader(w, startIdx, startRatio) {
  let idx = startIdx, page = 0, pages = 1, W = 0, playing = false, raf = 0, lastT = 0, acc = 0, sx = 0, sy = 0, swiped = false, svt = 0, cur = startRatio || 0, rz = 0;
  const el = document.createElement('div'); el.id = 'reader'; document.body.appendChild(el);
  let rb = null, pgs = null; const ch = () => w.chapters[idx], paged = () => P.mode === 'swipe' || P.mode === 'tap';
  const ratio = () => { if (!rb) return cur; if (paged()) return pages > 1 ? page / (pages - 1) : 0; const m = rb.scrollHeight - rb.clientHeight; return m > 0 ? rb.scrollTop / m : 0; };
  const progress = () => { cur = ratio(); const i = $('#rbi', el), p = $('#rpc', el); if (i) i.style.width = Math.round((paged() ? (page + 1) / pages : cur) * 100) + '%'; if (p) p.textContent = paged() ? (page + 1) + ' / ' + pages : Math.round(cur * 100) + '%'; };
  const save = () => { clearTimeout(svt); svt = setTimeout(() => kset('resume', { w: w.id, c: ch().id, r: cur, at: now(), rd: 1 }), 300); };
  const stopAuto = () => { playing = false; cancelAnimationFrame(raf); const b = $('#rp', el); if (b) b.textContent = '▶'; };
  const startAuto = () => { if (P.mode !== 'auto') return; playing = true; acc = 0; lastT = 0; const b = $('#rp', el); if (b) b.textContent = '⏸'; raf = requestAnimationFrame(tick); };
  const toggleAuto = () => { if (playing) { stopAuto(); el.classList.remove('nobars'); } else { startAuto(); el.classList.add('nobars'); } };
  function tick(t) {
    if (!playing) return; if (!lastT) lastT = t; acc += SPEEDS[P.speed] * Math.min(0.2, (t - lastT) / 1000); lastT = t; const st = Math.floor(acc);
    if (st > 0) { acc -= st; rb.scrollTop += st; }
    if (rb.scrollTop >= rb.scrollHeight - rb.clientHeight - 1) { stopAuto(); el.classList.remove('nobars'); toast('End of chapter'); } else raf = requestAnimationFrame(tick);
  }
  function layout() {
    const cs = getComputedStyle(rb), pad = 22; W = rb.clientWidth; const H = rb.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    pgs.style.height = H + 'px'; pgs.style.columnWidth = (W - 2 * pad) + 'px'; pgs.style.columnGap = (2 * pad) + 'px'; pgs.style.padding = '0 ' + pad + 'px';
    pages = Math.max(1, Math.round(pgs.scrollWidth / W));
  }
  function goPage(n, anim) {
    if (n < 0) return prevChapter(true); if (n >= pages) return nextChapter();
    page = n; pgs.style.transition = anim && P.anim ? '' : 'none'; pgs.style.transform = 'translateX(' + (-page * W) + 'px)'; progress(); save();
  }
  const nextChapter = () => { if (idx < w.chapters.length - 1) { idx++; render(0); } else toast('End of the story'); };
  const prevChapter = end => { if (idx > 0) { idx--; render(end ? 1 : 0); } else toast('This is the first chapter'); };
  function place(r) {
    if (paged()) { layout(); goPage(Math.max(0, Math.min(pages - 1, Math.round(r * (pages - 1)))), false); }
    else { const m = rb.scrollHeight - rb.clientHeight; rb.scrollTop = r * m; progress(); }
  }
  function render(r) {
    stopAuto(); const c = ch();
    el.className = 'rd rd-' + P.rtheme + ' m-' + P.mode;
    const paras = c.text ? c.text.split(/\n+/).map(p => '<p>' + esc(p) + '</p>').join('') : '<p class="mut">This chapter is empty.</p>';
    el.innerHTML = `<header class="rdbar"><button class="ib" id="rx" aria-label="Close reader"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button><div class="rdt"><b>${esc(w.title)}</b><span>${esc(c.title)}</span></div><button class="ib aa" id="ra" aria-label="Reading options">Aa</button></header>
      <div class="rdbody" id="rb"><div class="pgs" id="pgs"><article class="read">${paras}</article>${paged() ? '' : `<div class="rdnav"><button class="btn" id="cp" ${idx ? '' : 'disabled'}>‹ Previous</button><span class="mut">Chapter ${idx + 1} of ${w.chapters.length}</span><button class="btn primary" id="cn" ${idx < w.chapters.length - 1 ? '' : 'disabled'}>Next ›</button></div>`}</div></div>
      <footer class="rdfoot"><button class="ib" id="rl" aria-label="${paged() ? 'Previous page' : 'Previous chapter'}">‹</button><div class="rbar"><i id="rbi"></i></div><span id="rpc" class="rpc"></span>${P.mode === 'auto' ? '<button class="ib" id="rp" aria-label="Play or pause">▶</button>' : ''}<button class="ib" id="rs" aria-label="Read aloud">🔊</button><button class="ib" id="rn" aria-label="${paged() ? 'Next page' : 'Next chapter'}">›</button></footer>`;
    rb = $('#rb', el); pgs = $('#pgs', el);
    $('#rx', el).onclick = close; $('#ra', el).onclick = () => prefSheet({ reader: true, after: d => { if (d.sl !== undefined || d.sp !== undefined) return; render(cur); } });
    $('#rl', el).onclick = () => paged() ? goPage(page - 1, true) : prevChapter(); $('#rn', el).onclick = () => paged() ? goPage(page + 1, true) : nextChapter();
    if ($('#cp', el)) { $('#cp', el).onclick = () => prevChapter(); $('#cn', el).onclick = () => nextChapter(); }
    if ($('#rp', el)) $('#rp', el).onclick = toggleAuto;
    $('#rs', el).onclick = () => S.speaking ? stopSpeak() : speak(c.text || '');
    rb.onscroll = () => { if (!paged()) { progress(); save(); } };
    rb.onclick = e => {
      if (swiped) { swiped = false; return; } if (e.target.closest('button')) return; const x = e.clientX / window.innerWidth;
      if (P.mode === 'tap') { if (x < 0.33) return goPage(page - 1, true); if (x > 0.67) return goPage(page + 1, true); }
      if (P.mode === 'auto') return toggleAuto(); el.classList.toggle('nobars');
    };
    rb.onpointerdown = e => { sx = e.clientX; sy = e.clientY; };
    rb.onpointerup = e => { if (P.mode !== 'swipe') return; const dx = e.clientX - sx, dy = e.clientY - sy; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped = true; goPage(page + (dx < 0 ? 1 : -1), true); setTimeout(() => { swiped = false; }, 350); } };
    requestAnimationFrame(() => { place(r); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (rb && el.isConnected) place(cur); }); });
  }
  const onResize = () => { clearTimeout(rz); rz = setTimeout(() => { if (el.isConnected) render(cur); }, 200); };
  function close() { stopAuto(); stopSpeak(); window.removeEventListener('resize', onResize); clearTimeout(svt); kset('resume', { w: w.id, c: ch().id, r: cur, at: now(), rd: 1 }); el.remove(); if (S.cur) vChapter(w.id, ch().id); else if (S.tab === 'stories' && !S.stack.length) vStories(); }
  window.addEventListener('resize', onResize); render(startRatio || 0);
  return { close };
}

/* ---------- writing goal, streak, resume */
const p2 = n => ('0' + n).slice(-2), dayKey = d => { d = d || new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
async function logWords(n) {
  if (!(n > 0)) return; const lg = await kget('log', {}), k = dayKey(), prev = lg[k] || 0, goal = await kget('goal', 300); lg[k] = prev + n; await kset('log', lg);
  if (goal && prev < goal && prev + n >= goal) toast('🎉 Daily goal reached!');
}
function streakOf(lg, goal) { let n = 0; const d = new Date(), ok = k => (lg[k] || 0) >= Math.max(1, goal || 1); if (!ok(dayKey(d))) d.setDate(d.getDate() - 1); while (ok(dayKey(d)) && n < 3650) { n++; d.setDate(d.getDate() - 1); } return n; }
async function goalCardHtml() {
  const goal = await kget('goal', 300), lg = await kget('log', {}), today = lg[dayKey()] || 0, st = streakOf(lg, goal), pct = goal ? Math.min(100, Math.round(today / goal * 100)) : 0;
  return `<div class="goal tap" id="goal"><div class="ring" style="--p:${pct}"><b>${goal ? pct + '%' : '–'}</b></div><div class="meta"><div class="t">${goal ? today.toLocaleString() + ' / ' + goal.toLocaleString() + ' words today' : today.toLocaleString() + ' words today'}</div><div class="m">${st ? '🔥 ' + st + '-day streak' : goal ? 'Write ' + goal + ' words to start a streak' : 'Set a daily goal'}</div></div>${CHEV}</div>`;
}
function goalSheet() {
  kget('goal', 300).then(g => modal(`<h2>🎯 Daily writing goal</h2><p class="mut">Words you type or dictate count. Text written by the AI doesn’t.</p><div class="row">${[0, 100, 200, 300, 500, 1000].map(n => `<button class="chip ${g === n ? 'on' : ''}" data-g="${n}">${n ? n + ' words' : 'Off'}</button>`).join('')}</div><button class="btn" data-a="x" style="margin-top:14px">Close</button>`,
    (sh, close) => { sh.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a) return close(); await kset('goal', parseInt(b.dataset.g, 10)); close(); if (S.tab === 'stories' && !S.stack.length) vStories(); }; }));
}
async function openResume(rs) {
  const w = await get('works', rs.w), c = w && w.chapters.find(x => x.id === rs.c); if (!c) return toast('That chapter is gone.', true);
  S.pendR = rs.r || 0; S.autoReader = !!rs.rd; S.stack.push(() => vWork(w.id)); nav(() => vChapter(w.id, c.id));
}

/* ---------- AI helpers: rewrite, check, recap */
const ctxFor = async (w, c, allAssets) => { const ctx = await buildCtx(w, c, allAssets ? (await all('assets')).map(a => a.id) : null); ctx.recent = ''; return ctx; };
const RW = [['polish', '🎙️ Clean up my dictation', 'Fix punctuation, paragraphs and speech-to-text slips. Keeps your words.', 'Clean up this dictated text: fix punctuation, capitalisation, paragraph breaks and obvious speech-to-text mistakes. Keep my wording and meaning. Do not add or remove ideas.'],
  ['tighten', '✂️ Tighten', 'Cut filler and repetition.', 'Tighten it: cut filler, repetition and weak qualifiers while keeping my voice and every plot point.'],
  ['vivid', '🎨 More vivid', 'Concrete, sensory detail.', 'Make it more vivid with concrete, specific, sensory detail. Keep the length close to the original.'],
  ['human', '🧑 Sound more human', 'Replace stock phrases and robotic rhythm.', 'Make it sound like a real person wrote it: vary the rhythm, replace clichés and stock phrases with specific details, trim neat summary lines. Keep the plot exactly the same.']];
function rewriteSheet(w, c, ta) {
  const s0 = ta.selectionStart, e0 = ta.selectionEnd, hasSel = e0 - s0 > 1, text = hasSel ? ta.value.slice(s0, e0) : ta.value;
  if (!text.trim()) return toast('Write something first.', true);
  if (text.length > 6000) return toast('That’s a lot at once. Select a part (up to about 1,000 words) and try again.', true);
  modal(`<h2>✨ Rewrite</h2><p class="mut">${hasSel ? 'Your selection, ' : 'The whole chapter, '}${words(text).toLocaleString()} words.${hasSel ? '' : ' Select a passage first to rewrite just that.'}</p>
    <div class="modes" id="rwl">${RW.map(r => `<button class="mopt" data-rw="${r[0]}"><b>${r[1]}</b><span>${r[2]}</span></button>`).join('')}<button class="mopt" data-rw="mood"><b>🎭 Change the mood</b><span>Say the mood you want.</span></button></div>
    <div id="rwm" hidden><label>Mood</label><input type="text" id="rwi" placeholder="e.g. tense, tender, darkly funny"><button class="btn primary" id="rwg" style="margin-top:8px">Rewrite</button></div>
    <div id="rwo" style="margin-top:10px"></div><button class="btn" data-a="x" style="margin-top:8px">Cancel</button>`,
    (sh, close) => {
      let kind = '', res = '';
      const run = async () => {
        const out = $('#rwo', sh), stop = working(out, 'Rewriting'); let instr;
        if (kind === 'mood') { const m = $('#rwi', sh).value.trim(); if (!m) { stop(); out.innerHTML = '<div class="note bad">Say which mood you want.</div>'; return; } instr = `Rewrite it in a ${m} mood, keeping the same events.`; } else instr = RW.find(r => r[0] === kind)[3];
        try {
          const d = await cloud({ prompt: `${instr} Keep the same point of view, tense and names. Reply with the rewritten text only, no notes or quotation marks.\n\nTEXT:\n${text}`, context: await ctxFor(w, c), max_tokens: Math.min(2200, Math.ceil(words(text) * 1.7) + 200) }); stop(); res = (d.text || '').trim();
          out.innerHTML = `<div class="mut">Rewritten by ${esc(viaText(d))}</div><div class="read" style="margin:8px 0">${res.split(/\n+/).map(p => '<p>' + esc(p) + '</p>').join('')}</div><div class="row"><button class="btn primary" id="rwk">Replace</button><button class="btn" id="rwt">Try again</button></div>`;
          $('#rwk', sh).onclick = () => { c.versions = c.versions || []; c.versions.unshift({ at: now(), text: ta.value, label: 'before Rewrite' }); c.versions = c.versions.slice(0, 5); ta.setRangeText(res, hasSel ? s0 : 0, hasSel ? e0 : ta.value.length, 'end'); ta.dispatchEvent(new Event('input')); close(); toast('Replaced'); };
          $('#rwt', sh).onclick = run;
        } catch (e) { stop(); errBox(out, e); }
      };
      sh.onclick = e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.a === 'x') return close(); if (d.rw) { kind = d.rw; $$('.mopt', sh).forEach(x => x.classList.toggle('on', x === b)); if (kind === 'mood') { $('#rwm', sh).hidden = false; $('#rwg', sh).onclick = run; $('#rwi', sh).focus(); } else { $('#rwm', sh).hidden = true; run(); } } };
    });
}
/* Offline checks: no AI needed. Finds writing slips like a repeated or cut-off line. */
function localChecks(text) {
  const out = [], T = String(text || ''), norm = x => x.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
  const q = s => '“' + (s.length > 90 ? s.slice(0, 90).trim() + '…' : s.trim()) + '”';
  const paras = T.split(/\n+/).map(x => x.trim()).filter(Boolean), segs = [];
  paras.forEach(p => (p.match(/[^.!?…]+(?:[.!?…]+["”’']?|$)\s*/g) || [p]).forEach(x => { if (x.trim()) segs.push(x.trim()); }));
  const seen = new Map();
  segs.forEach((x, i) => { const n = norm(x); if (n.split(' ').length >= 6) { if (seen.has(n)) out.push('Repeated line: ' + q(x)); else seen.set(n, i); } });
  for (let i = 0; i < segs.length - 1; i++) {
    const a = norm(segs[i]), b = norm(segs[i + 1]); if (a.length >= 20 && b.length > a.length && b.startsWith(a) && !seen.has(a + '!')) out.push('A line is cut off and then written again in full: ' + q(segs[i]));
  }
  paras.forEach(p => { const last = p.slice(-1); if (/[-‐‑–—]$/.test(p) && !/[.!?"”’']$/.test(p)) out.push('A line stops in the middle of a word or thought: ' + q(p.slice(-70))); else if (/[\p{L}\p{N}]$/u.test(p) && p.length > 60) out.push('A paragraph ends without punctuation: ' + q(p.slice(-70))); const qd = (p.match(/"/g) || []).length, lo = (p.match(/“/g) || []).length, lc = (p.match(/”/g) || []).length; if (qd % 2 || lo !== lc) out.push('Quote marks do not match: ' + q(p.slice(0, 70))); });
  const rw = T.match(/\b([A-Za-z]{2,})\s+\1\b/gi); if (rw) [...new Set(rw.map(x => x.toLowerCase()))].slice(0, 5).forEach(x => { if (!/^(had had|that that)$/.test(x)) out.push('Word repeated: “' + x + '”'); });
  return [...new Set(out)].slice(0, 12);
}
const CHECK_RULES = `You are a careful continuity editor. Read the CHAPTER TEXT slowly, twice. Hunt for real problems inside the text itself AND against the story notes, characters/places/things list and earlier chapters (if any are given; they may be empty).
Look for:
1. Facts that clash: names, ages, looks, abilities, places, weapons, time of day, weather.
2. Knowledge slips: a character acts as if they know someone and later asks who they are (or the reverse); someone knows something they were never told.
3. Body and object continuity: who is holding, touching or wearing what. Flag it when a hand, weapon or object is in one place and then used somewhere else with no change shown.
4. Position and movement: characters who are in two places, move without a transition, or speak from where they could not.
5. Speaker problems: lines where it is unclear who is talking, or a reply that does not answer what was said.
6. Wording that contradicts itself (cold night but a firestorm is fine; breath fogging on a character who is shown not to breathe is not).
7. A passage repeated, cut off, or restarted.
Rules: quote the exact few words, then say what is wrong, then give a short fix. One line per problem, in this form: - "quote" — problem. Fix: ...
Report only real problems you can point to. Do not invent problems and do not comment on style or quality. Do not rewrite the chapter. If, after two careful reads, you really find nothing, reply exactly: No problems found.`;
function checkChunks(t) { const out = []; let i = 0; while (i < t.length && out.length < 6) { let e = Math.min(t.length, i + 5500); if (e < t.length) { const k = t.lastIndexOf('\n', e); if (k > i + 3000) e = k; } out.push(t.slice(Math.max(0, i - 400), e)); i = e; } return out; }
function checkSheet(w, c) {
  if (!(c.text || '').trim()) return toast('This chapter is empty.', true);
  modal(`<h2>🔎 Consistency check</h2><p class="mut">Finds slips inside this chapter (repeated or cut-off lines, who knows whom, who is holding what, who is where) and clashes with your story notes, characters and earlier chapters.</p><div class="row"><button class="btn primary" id="ckg">Check this chapter</button><button class="btn" data-a="x">Close</button></div><div id="cko" style="margin-top:10px"></div>`,
    (sh, close) => {
      sh.addEventListener('click', e => { if (e.target.dataset && e.target.dataset.a) close(); });
      const card = l => `<div class="card"><div>${esc(l)}</div><button class="btn sm" data-ci="${esc(l)}" style="margin-top:6px">Save as idea</button></div>`;
      $('#ckg', sh).onclick = async () => {
        const out = $('#cko', sh), loc = localChecks(c.text), head = loc.length ? `<div class="mut">Found without the AI</div>` + loc.map(card).join('') : '';
        out.innerHTML = head; const box = document.createElement('div'); out.appendChild(box); const stop = working(box, 'Checking'); $('#ckg', sh).disabled = true;
        try {
          const ctx = await ctxFor(w, c, true), parts = checkChunks(c.text), found = []; let via = '';
          for (let k = 0; k < parts.length; k++) {
            const d = await cloud({ prompt: `${CHECK_RULES}\n\nCHAPTER TEXT${parts.length > 1 ? ` (part ${k + 1} of ${parts.length})` : ''}:\n${parts[k]}`, context: ctx, max_tokens: 900 }); via = viaText(d);
            if (!/no problems found|no contradictions found/i.test(d.text || '')) (d.text || '').split(/\n+/).map(x => x.replace(/^[-*•\d.)\s]+/, '').trim()).filter(x => x.length > 8).forEach(x => { if (!found.some(y => y.slice(0, 40) === x.slice(0, 40))) found.push(x); });
          }
          stop(); box.innerHTML = found.length ? `<div class="mut">Checked by ${esc(via)}</div>` + found.map(card).join('') : (loc.length ? `<div class="note">The AI found nothing more${via ? ' (' + esc(via) + ')' : ''}.</div>` : '<div class="note">✅ No problems found.</div>');
          $$('[data-ci]', sh).forEach(b => b.onclick = async () => { await put('inbox', { id: uid(), text: 'Fix: ' + b.dataset.ci, created: now(), done: false, kind: 'idea', work_id: w.id }); b.disabled = true; toast('Saved to Ideas'); });
        } catch (e) { stop(); errBox(box, e); }
        $('#ckg', sh).disabled = false;
      };
    });
}
async function recapText(w, c) {
  const d = await cloud({ prompt: `Summarise this chapter in two sentences (under 60 words) as story-so-far memory: who is involved, what changed, and any open thread. Plain prose only, no preamble.\n\n${(c.text || '').slice(0, 6000)}`, context: {}, max_tokens: 160 });
  return (d.text || '').trim().replace(/^["“]|["”]$/g, '');
}
function recapSheet(w, c) {
  modal(`<h2>📝 Chapter recap</h2><p class="mut">A short summary the AI reads to remember this chapter in long stories.</p><textarea id="rcx" placeholder="No recap yet">${esc(c.summary || '')}</textarea>
    <div class="row" style="margin-top:10px"><button class="btn primary" id="rcs">Save</button><button class="btn" id="rcw">✨ Write it for me</button><button class="btn" data-a="x">Close</button></div><div id="rco" style="margin-top:10px"></div>`,
    (sh, close) => {
      sh.addEventListener('click', e => { if (e.target.dataset && e.target.dataset.a) close(); });
      $('#rcs', sh).onclick = async () => { c.summary = $('#rcx', sh).value.trim().slice(0, 600); await saveWork(w, false); close(); toast('Saved'); };
      $('#rcw', sh).onclick = async () => {
        if (!(c.text || '').trim()) return toast('This chapter is empty.', true); const out = $('#rco', sh), stop = working(out, 'Summarising');
        try { const t = await recapText(w, c); stop(); out.innerHTML = ''; $('#rcx', sh).value = t; } catch (e) { stop(); errBox(out, e); }
      };
    });
}
function recapAll(w) {
  const todo = w.chapters.filter(c => (c.text || '').trim() && !c.summary);
  if (!todo.length) return toast('Every chapter with text already has a recap.');
  modal(`<h2>📝 Recap all chapters</h2><p class="mut">${todo.length} chapter${todo.length === 1 ? '' : 's'} need a recap. Each one is a short request to the cloud AI.</p><div class="row"><button class="btn primary" id="rag">Write them</button><button class="btn" data-a="x">Close</button></div><div id="rao" style="margin-top:10px"></div>`,
    (sh, close) => {
      sh.addEventListener('click', e => { if (e.target.dataset && e.target.dataset.a) close(); });
      $('#rag', sh).onclick = async () => {
        $('#rag', sh).disabled = true; const out = $('#rao', sh); let n = 0;
        try { for (const c of todo) { out.innerHTML = `<div class="note">Recap ${n + 1} of ${todo.length}…</div>`; c.summary = (await recapText(w, c)).slice(0, 600); await saveWork(w, false); n++; } out.innerHTML = `<div class="note">✅ ${n} recap${n === 1 ? '' : 's'} saved.</div>`; vWork(w.id); }
        catch (e) { errBox(out, e); if (n) vWork(w.id); } $('#rag', sh).disabled = false;
      };
    });
}

/* ---------- export (TXT, DOCX, EPUB) */
const te = new TextEncoder();
const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = crcT[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files) {
  const u16 = n => [n & 255, (n >> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255], parts = [], cen = []; let off = 0;
  for (const f of files) {
    const name = te.encode(f.name), data = typeof f.data === 'string' ? te.encode(f.data) : f.data, crc = crc32(data);
    const lh = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), 0, 0]);
    parts.push(lh, name, data);
    cen.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off)]), name);
    off += lh.length + name.length + data.length;
  }
  const cdSize = cen.reduce((a, p) => a + p.length, 0);
  return new Blob([...parts, ...cen, new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(off), 0, 0])]);
}
const xe = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const paras = t => String(t || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
const safeName = s => (String(s).replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'story').slice(0, 60);
function buildTxt(w) { return w.title + '\n' + '='.repeat(Math.min(40, w.title.length)) + '\n\n' + w.chapters.map(c => c.title + '\n\n' + paras(c.text).join('\n\n')).join('\n\n\n') + '\n'; }
function buildDocx(w) {
  const P_ = (t, o) => `<w:p>${o ? `<w:pPr>${o.pb ? '<w:pageBreakBefore/>' : ''}${o.c ? '<w:jc w:val="center"/>' : ''}</w:pPr>` : ''}<w:r>${o && o.b ? `<w:rPr><w:b/><w:sz w:val="${o.sz || 24}"/></w:rPr>` : ''}<w:t xml:space="preserve">${xe(t)}</w:t></w:r></w:p>`;
  const body = P_(w.title, { b: 1, sz: 52, c: 1 }) + w.chapters.map(c => P_(c.title, { b: 1, sz: 34, pb: 1 }) + paras(c.text).map(t => P_(t)).join('')).join('');
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zipStore([{ name: '[Content_Types].xml', data: X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
    { name: '_rels/.rels', data: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { name: 'word/document.xml', data: X + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '</w:body></w:document>' }]);
}
function buildEpub(w) {
  const X = '<?xml version="1.0" encoding="UTF-8"?>', H = t => X + '<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en"><head><meta charset="utf-8"/><title>' + xe(t) + '</title></head><body>', img = w.cover && w.cover.img && /^data:image\/jpeg;base64,/.test(w.cover.img) ? Uint8Array.from(atob(w.cover.img.split(',')[1]), ch => ch.charCodeAt(0)) : null;
  const files = [{ name: 'mimetype', data: 'application/epub+zip' }, { name: 'META-INF/container.xml', data: X + '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' }];
  w.chapters.forEach((c, i) => files.push({ name: `OEBPS/ch${i + 1}.xhtml`, data: H(c.title) + `<h2>${xe(c.title)}</h2>` + paras(c.text).map(t => '<p>' + xe(t) + '</p>').join('') + '</body></html>' }));
  files.push({ name: 'OEBPS/nav.xhtml', data: X + '<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><meta charset="utf-8"/><title>Contents</title></head><body><nav epub:type="toc"><h1>Contents</h1><ol>' + w.chapters.map((c, i) => `<li><a href="ch${i + 1}.xhtml">${xe(c.title)}</a></li>`).join('') + '</ol></nav></body></html>' });
  if (img) files.push({ name: 'OEBPS/cover.jpg', data: img });
  files.push({ name: 'OEBPS/content.opf', data: X + `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">urn:uuid:${w.id}</dc:identifier><dc:title>${xe(w.title)}</dc:title><dc:language>en</dc:language><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${img ? '<item id="cover" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>' : ''}${w.chapters.map((c, i) => `<item id="c${i + 1}" href="ch${i + 1}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${w.chapters.map((c, i) => `<itemref idref="c${i + 1}"/>`).join('')}</spine></package>` });
  return zipStore(files);
}
async function deliver(blob, name, type) {
  const f = new File([blob], name, { type });
  try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return 'shared'; } } catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); return 'download';
}
function exportSheet(w) {
  const total = words(w.chapters.map(c => c.text).join(' '));
  modal(`<h2>⬇️ Export “${esc(w.title)}”</h2><p class="mut">${w.chapters.length} chapter${w.chapters.length === 1 ? '' : 's'}, ${total.toLocaleString()} words. Choose a format, then Save to Files, AirDrop or send it anywhere.</p>
    <div class="modes"><button class="mopt" data-ex="epub"><b>EPUB</b><span>An ebook for Books, Kindle apps and e-readers.</span></button><button class="mopt" data-ex="docx"><b>Word (DOCX)</b><span>Opens in Word, Pages and Google Docs.</span></button><button class="mopt" data-ex="txt"><b>Plain text</b><span>Works everywhere.</span></button></div><div id="exo" class="mut" style="margin-top:8px"></div><button class="btn" data-a="x" style="margin-top:10px">Close</button>`,
    (sh, close) => {
      sh.onclick = async e => {
        const b = e.target.closest('button'); if (!b) return; if (b.dataset.a) return close(); const k = b.dataset.ex; if (!k) return; const nm = safeName(w.title);
        try {
          const r = k === 'txt' ? await deliver(new Blob([buildTxt(w)], { type: 'text/plain' }), nm + '.txt', 'text/plain') : k === 'docx' ? await deliver(buildDocx(w), nm + '.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') : await deliver(buildEpub(w), nm + '.epub', 'application/epub+zip');
          $('#exo', sh).textContent = r === 'cancel' ? '' : r === 'shared' ? 'Sent to the share sheet.' : 'Downloaded. Look in your Downloads or Files.';
        } catch (er) { $('#exo', sh).innerHTML = '<span class="bad">' + esc(er.message || 'Could not export.') + '</span>'; }
      };
    });
}

/* ---------- covers */
const HUES = [8, 28, 48, 150, 190, 215, 265, 320];
const covBg = w => { const c = w.cover || {}; if (c.img) return `background:url(${c.img}) center/cover`; const h = c.h != null ? c.h : hueOf(w.title); return `--c1:hsl(${h} 62% 46%);--c2:hsl(${(h + 40) % 360} 58% 24%)`; };
const covCls = w => (w.cover && w.cover.pat && !w.cover.img ? ' pat-' + w.cover.pat : '');
const covLetter = w => w.cover && w.cover.img ? '' : esc((w.title.trim()[0] || '?').toUpperCase());
function coverSheet(w) {
  w.cover = w.cover || {};
  const body = () => { const c = w.cover; return `<div class="cvprev"><div class="pcov${covCls(w)}" style="${covBg(w)}">${c.img ? '' : `<span>${esc(w.title)}</span>`}</div></div>
    <label>Colour</label><div class="row">${HUES.map(h => `<button class="sw ${c.h === h && !c.img ? 'on' : ''}" data-ch="${h}" style="background:hsl(${h} 62% 46%)" aria-label="Colour ${h}"></button>`).join('')}</div>
    <label>Pattern</label><div class="row">${[['', 'Plain'], ['lines', 'Lines'], ['dots', 'Dots'], ['rays', 'Rays']].map(p => `<button class="chip ${(c.pat || '') === p[0] && !c.img ? 'on' : ''}" data-cp="${p[0]}">${p[1]}</button>`).join('')}</div>
    <label>Or use a picture</label><input type="file" id="cvf" accept="image/*">${c.img ? '<button class="btn sm danger" data-cx="1" style="margin-top:8px">Remove picture</button>' : ''}
    <div class="row" style="margin-top:14px"><button class="btn" data-cg="1">🖼️ Get a cover prompt</button><button class="btn primary" data-a="x">Done</button></div><div id="cvo" style="margin-top:10px"></div>`; };
  modal('<h2>🖼️ Cover</h2><div id="cvb"></div>', (sh, close) => {
    const draw = () => { $('#cvb', sh).innerHTML = body(); $('#cvf', sh).onchange = async e => { const f = e.target.files[0]; if (!f) return; try { w.cover.img = await downscale(f, 500); await saveWork(w, false); draw(); } catch (er) { toast(er.message, true); } }; };
    draw();
    sh.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.a === 'x') { close(); if (S.stack.length) vWork(w.id); else vStories(); return; }
      if (d.ch) { w.cover.h = parseInt(d.ch, 10); delete w.cover.img; } else if (d.cp !== undefined) { w.cover.pat = d.cp; delete w.cover.img; } else if (d.cx) delete w.cover.img;
      else if (d.cg) {
        const out = $('#cvo', sh), stop = working(out, 'Writing a cover prompt');
        try { const dd = await cloud({ prompt: `Write one precise image-generation prompt for a book cover for this story: subject, composition, lighting, colour palette and art style, with empty space for the title. Then a line starting "Negative:" listing things to avoid (extra fingers, bad anatomy, text artifacts). Title: ${w.title}.`, context: await ctxFor(w, null), max_tokens: 350 }); stop();
          out.innerHTML = `<pre class="prompt">${esc(dd.text || '')}</pre><button class="btn sm" id="cvc">Copy</button>`; $('#cvc', sh).onclick = async () => { try { await navigator.clipboard.writeText(dd.text || ''); toast('Copied'); } catch (er) { toast('Press and hold to copy.', true); } }; } catch (er) { stop(); errBox(out, er); }
        return;
      } else return;
      await saveWork(w, false); draw();
    };
  });
}

/* ---------- backup and restore */
async function makeBackup() {
  const kv = {}; for (const k of ['styles', 'goal', 'log', 'prefs', 'human', 'size', 'rate', 'theme']) { const v = await kget(k, undefined); if (v !== undefined) kv[k] = v; }
  return { kind: 'pocket-backup', v: 1, at: now(), works: await all('works'), assets: await all('assets'), universes: await all('universes'), inbox: await all('inbox'), kv };
}
async function restoreBackup(o) {
  await backupLocal('before-restore-file'); let n = 0;
  for (const s of ['works', 'assets', 'universes', 'inbox']) for (const x of o[s] || []) { await put(s, x); n++; }
  const kv = o.kv || {};
  for (const k of Object.keys(kv)) {
    if (k === 'styles') { const cur = await kget('styles', []), ids = new Set(cur.map(x => x.id)); await kset('styles', cur.concat((kv.styles || []).filter(x => !ids.has(x.id)))); }
    else if (k === 'log') { const cur = await kget('log', {}); for (const d of Object.keys(kv.log || {})) cur[d] = Math.max(cur[d] || 0, kv.log[d]); await kset('log', cur); }
    else await kset(k, kv[k]);
  }
  S.size = await kget('size', 18); S.rate = await kget('rate', 1); await loadPrefs(); applyTheme(await kget('theme', 'auto')); return n;
}
function backupSheet() {
  modal(`<h2>☁️ Back up and restore</h2><p class="mut">One file with all your stories, assets, ideas, learned styles, goals and settings. Keep it in Files or iCloud Drive, or send it to yourself. Your Cloud token is never included.</p>
    <label>Passphrase (optional: 8+ characters encrypts the file)</label><input type="password" id="bkp" autocomplete="off"><button class="btn primary" id="bkg" style="margin-top:10px;width:100%">Save a backup file</button>
    <label>Restore from a backup file</label><input type="file" id="bkr"><p class="mut">Restoring adds and updates. It never deletes anything, and a safety copy is made first.</p><div id="bkm" style="margin-top:8px"></div><button class="btn" data-a="x" style="margin-top:10px">Close</button>`,
    (sh, close) => {
      const msg = (t, bad) => { if (!$('#bkm', sh) || !sh.isConnected) return toast(t, bad); $('#bkm', sh).innerHTML = `<div class="note ${bad ? 'bad' : ''}">${esc(t)}</div>`; };
      sh.addEventListener('click', e => { if (e.target.dataset && e.target.dataset.a) close(); });
      $('#bkg', sh).onclick = async () => {
        try {
          const pw = $('#bkp', sh).value; if (pw && pw.length < 8) return msg('Use at least 8 characters, or leave it empty for no encryption.', true);
          const o = await makeBackup(), text = pw ? await Bundle.encrypt(o, pw) : JSON.stringify(o), d = new Date(), nm = `Pocket-backup-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}.stbackup`;
          const r = await deliver(new Blob([text], { type: 'application/json' }), nm, 'application/json'); if (r === 'cancel') return; await kset('lastbk', now()); msg(r === 'shared' ? 'Saved. Choose “Save to Files” to keep it.' : 'Downloaded. Look in your Downloads or Files.');
        } catch (e) { msg(e.message || 'Could not make the backup.', true); }
      };
      $('#bkr', sh).onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        try {
          const text = await f.text(); let o; try { o = JSON.parse(text); } catch (er) { throw new Error('That is not a Pocket backup file.'); }
          if (o && o.salt && o.data) { const pw = await ask('Passphrase', 'This backup is encrypted. Enter its passphrase.'); if (!pw) return; o = await Bundle.decrypt(text, pw); }
          if (!o || o.kind !== 'pocket-backup') throw new Error('That is not a Pocket backup file.');
          const n = await restoreBackup(o); msg(`Restored ${n} item${n === 1 ? '' : 's'}.`); toast('Restored');
        } catch (er) { msg(er.message || 'Could not restore.', true); }
      };
    });
}


/* ---------- ElevenLabs voice */
async function voiceSheet() {
  const v0 = await kget('voice', {}), v = Object.assign({ on: false, key: '', id: '', name: '', model: 'eleven_flash_v2_5', speed: 1 }, v0);
  modal(`<h2>🎙️ Reading voice</h2><p class="mut">Use a natural ElevenLabs voice instead of the phone’s robot voice. It needs internet and your own free ElevenLabs account. The text you read is sent to ElevenLabs. Your key stays on this phone only and is never put in backups or sync.</p>
    <label>ElevenLabs API key</label><input type="password" id="vk" autocomplete="off" placeholder="paste it here, nowhere else" value="${esc(v.key)}"><button class="btn" id="vl" style="margin-top:8px;width:100%">Load my voices</button>
    <label>Voice</label><select id="vs"><option value="${esc(v.id)}">${esc(v.name || 'Load voices first')}</option></select>
    <label>Speed</label><div class="row" id="vsp">${[0.8, 0.9, 1, 1.1, 1.2].map(x => `<button class="chip ${v.speed === x ? 'on' : ''}" data-sp="${x}">${x}×</button>`).join('')}</div>
    <div class="row" style="margin-top:12px"><button class="btn" id="vp">▶ Preview</button><button class="btn primary" id="vsv">Save and use it</button></div>
    <div id="vm" style="margin-top:8px"></div><button class="btn" id="voff" style="margin-top:8px;width:100%">${v.on ? 'Switch back to the phone voice' : 'Remove key'}</button><button class="btn" data-a="x" style="margin-top:8px;width:100%">Close</button>`,
    (sh, close) => {
      const msg = (t, bad) => { $('#vm', sh).innerHTML = `<div class="note ${bad ? 'bad' : ''}">${esc(t)}</div>`; }; let sp = v.speed;
      const cur = () => { const o = $('#vs', sh).selectedOptions[0]; return Object.assign({}, v, { key: $('#vk', sh).value.trim(), id: o ? o.value : '', name: o ? o.textContent : '', speed: sp }); };
      $('#vsp', sh).onclick = e => { const b = e.target.closest('[data-sp]'); if (!b) return; sp = parseFloat(b.dataset.sp); $$('#vsp .chip', sh).forEach(c => c.classList.toggle('on', c === b)); };
      $('#vl', sh).onclick = async () => {
        const k = $('#vk', sh).value.trim(); if (!k) return msg('Paste your ElevenLabs key first.', true); msg('Loading…');
        try {
          const r = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': k } }); if (!r.ok) throw new Error(r.status === 401 ? 'That key was not accepted.' : 'ElevenLabs problem (' + r.status + ').');
          const j = await r.json(), list = (j.voices || []).sort((a, b) => a.name.localeCompare(b.name)); if (!list.length) throw new Error('No voices found on that account.');
          $('#vs', sh).innerHTML = list.map(x => `<option value="${esc(x.voice_id)}" ${x.voice_id === v.id ? 'selected' : ''}>${esc(x.name)}${x.labels && (x.labels.accent || x.labels.description) ? ' · ' + esc([x.labels.gender, x.labels.accent, x.labels.description].filter(Boolean).join(', ')) : ''}</option>`).join(''); msg(list.length + ' voices loaded. Pick one and press Preview.');
        } catch (e) { msg(e.message || 'Could not load voices. Check your internet.', true); }
      };
      $('#vp', sh).onclick = async () => {
        const c = cur(); if (!c.key || !c.id) return msg('Load your voices and pick one first.', true); msg('Getting a sample…');
        try { const url = await elFetch(c, 'The harbour was quiet, and Mara counted the coins one more time before she dared to hope.'); if (!EL.a) EL.a = new Audio(); EL.a.src = url; await EL.a.play(); msg('Playing.'); } catch (e) { msg(e.message, true); }
      };
      $('#vsv', sh).onclick = async () => { const c = cur(); if (!c.key || !c.id) return msg('Load your voices and pick one first.', true); c.on = true; await kset('voice', c); VOICE = c; toast('Voice saved'); close(); };
      $('#voff', sh).onclick = async () => { if (v.on) { VOICE = Object.assign({}, v, { on: false }); await kset('voice', VOICE); } else { VOICE = null; await kset('voice', null); } toast(v.on ? 'Using the phone voice' : 'Key removed'); close(); };
      sh.addEventListener('click', e => { if (e.target.dataset && e.target.dataset.a) close(); });
    });
}


/* ---------- update check */
const APP_VERSION = '1.9.3';
const vnum = v => String(v).split('.').map(n => parseInt(n, 10) || 0), newer = (a, b) => { const x = vnum(a), y = vnum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function reloadFresh() { try { const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map(r => r.unregister())); } catch (e) { } try { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); } catch (e) { } location.reload(); }
function updateSheet() {
  modal(`<h2>🔄 Check for updates</h2><p class="mut">You have version <b>${APP_VERSION}</b>.</p><div id="um" style="margin:10px 0"><div class="note">Checking…</div></div><div class="row"><button class="btn primary" id="ur" style="display:none">Update now</button><button class="btn" id="uf">Reload fresh copy</button></div><p class="mut">Your stories stay on this phone when you update.</p><button class="btn" data-a="x" style="margin-top:8px;width:100%">Close</button>`,
    (sh, close) => {
      sh.addEventListener('click', e => { if (e.target.dataset && e.target.dataset.a) close(); }); $('#uf', sh).onclick = reloadFresh; $('#ur', sh).onclick = reloadFresh;
      (async () => {
        const m = t => { $('#um', sh).innerHTML = `<div class="note">${esc(t)}</div>`; };
        try { const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw 0; const j = await r.json();
          if (newer(j.version, APP_VERSION)) { m('Version ' + j.version + ' is ready.' + (j.notes ? ' ' + j.notes : '')); $('#ur', sh).style.display = ''; } else m('You have the newest version.'); }
        catch (e) { m('Could not check. You may be offline.'); }
      })();
    });
}

/* ---------- first run + start */
function intro() {
  modal(`<h2>Welcome to Pocket</h2><p>Read your stories (even aloud), jot ideas, build characters with photos, and write on the go. It all works with no internet.</p><p>To move work between this phone and your laptop, use <b>Sync</b>: one encrypted file, one passphrase, nothing uploaded anywhere.</p><div class="note">The AI writer lives on your laptop. From here you can queue a request and it runs at the next sync.</div><button class="btn primary" data-a="x">Let’s go</button>`,
    (s, close) => { s.onclick = e => { if (e.target.dataset.a) { close(); kset('intro', true); } }; });
}
async function start() {
  try { await openDB(); } catch (e) { S.mem = true; }
  S.size = await kget('size', 18); S.rate = await kget('rate', 1); applyTheme(await kget('theme', 'auto')); await loadPrefs();
  { let rt = 0; $('#view').addEventListener('scroll', () => { if (!S.cur) return; clearTimeout(rt); rt = setTimeout(() => { const v = $('#view'), m = v.scrollHeight - v.clientHeight; if (S.cur) kset('resume', { w: S.cur.w, c: S.cur.c, r: m > 0 ? v.scrollTop / m : 0, at: now(), rd: 0 }); }, 400); }); }
  $$('#tabs button').forEach(b => b.onclick = () => show(b.dataset.tab)); $('#back').onclick = pop;
  show('stories');
  if (S.mem) toast('Private mode: nothing will be saved after you close this page.', true);
  else if (!await kget('intro', false)) intro();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { });
}
start();
})();
