'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const NAMES = { a: 'Inbox', b: 'One at a time', c: 'Wall' };
const q = new URLSearchParams(location.hash.slice(1));
const ui = { look: q.get('look') || 'a', place: q.get('place') || 'jobs', show: q.get('show') || 'normal', theme: q.get('theme') || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'), view: 'new', find: '', menu: false, keys: false, sheet: q.has('open'), list: false, me: 'resume', edit: null, saved: '', ask: 0 };
let st = { sel: 31, at: {}, step: {}, own: {}, apps: Object.fromEntries(APPS.map((a) => [a.id, a.stage])), done: {} };
const past = [];
const keep = () => { past.push(JSON.stringify(st)); if (past.length > 20) past.shift(); };

/* ---------- jobs ---------- */
const where = (j) => st.at[j.id] || 'new';
const step = (j) => st.step[j.id] || (j.t ? 'add' : 'make');
const guess = (j) => step(j) === 'add' || step(j) === 'copy' || step(j) === 'reading';
const RANK = { good: 0, ok: 1, weak: 2 };
const GROUPS = [['Closing soon', (j) => j.closes && !guess(j)], ['Good matches', (j) => j.m === 'good' && !guess(j)], ['Worth a look', (j) => j.m === 'ok' && !guess(j)], ['Needs its description', guess], ['Weak matches', () => true]];
const groupOf = (j) => GROUPS.findIndex(([, f]) => f(j));
function visible() {
  const f = ui.find.toLowerCase();
  return JOBS.filter((j) => where(j) === ui.view && (!f || `${j.co} ${j.title}`.toLowerCase().includes(f)))
    .map((j) => [groupOf(j), RANK[j.m], j]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((x) => x[2]);
}
const cur = () => { const v = visible(); return v.find((j) => j.id === st.sel) || v[0]; };
const nextAfter = (id, v = visible()) => { const i = v.findIndex((j) => j.id === id); return (v[i + 1] || v[i - 1] || {}).id; };
const STEP = { add: 'Add description', copy: 'Save what I copied', reading: 'Reading it…', make: 'Make my resume', making: 'Making your resume…', check: 'Check my resume', checking: 'It’s all true', open: 'Open application', filled: 'I applied' };
const WORD = { good: 'Good match', ok: 'Okay match', weak: 'Weak match' };

/* ---------- pieces ---------- */
const HUES = ['#7a3b1d', '#1f5c57', '#6b2447', '#2d4a86', '#5b5a1c', '#4a3a78', '#8a2f2f', '#2c5e36'];
const logo = (j, s) => LOGOS.has(j.id) ? `<span class="logo" style="--s:${s}px"><img src="logos/${j.id}.png" alt=""></span>`
  : `<span class="logo tile" style="--s:${s}px;--h:${HUES[[...j.co].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length]}" aria-hidden="true">${esc(j.co[0])}</span>`;
const match = (j) => { const g = guess(j), n = 3 - RANK[j.m]; return `<span class="match ${j.m} ${g ? 'guess' : ''}"><svg viewBox="0 0 16 12" aria-hidden="true">${[0, 1, 2].map((i) => `<rect x="${i * 6 + .5}" y="${8.5 - i * 4}" width="3" height="${3 + i * 4}" class="${i < n ? 'on' : ''}"/>`).join('')}</svg>${g ? `Guess: ${WORD[j.m].toLowerCase()}` : WORD[j.m]}</span>`; };
const btn = (act, label, key, cls = '', val = '') => `<button class="${cls}" data-act="${act}" data-val="${val}">${label}${key ? `<kbd>${key}</kbd>` : ''}</button>`;
const mainBtn = (j) => { const s = step(j); return btn('main', STEP[s], /ing$/.test(s) && s !== 'checking' ? '' : '↵', `go ${/ing$/.test(s) && s !== 'checking' ? 'busy' : ''}`); };
const deciding = (j) => where(j) === 'skipped' ? btn('restore', 'Bring it back', '') : btn('skip', 'Skip', 'S') + (where(j) === 'new' ? btn('keep', 'Keep', 'K') : '');
const more = (j) => `<span class="morebox">${btn('menu', '<span aria-label="More">•••</span>', '', 'quiet')}${ui.menu ? `<span class="menu"><a href="${j.url}" target="_blank" rel="noreferrer">Open the posting</a>${step(j) === 'open' || step(j) === 'filled' ? btn('note', 'Download my resume', '', '', 'Your resume would download here') + btn('back', 'Check my resume again', '') : ''}${btn('applied', 'I already applied', '')}</span>` : ''}</span>`;
const facts = (j) => [['Where', j.place + (j.unsure ? ' <em>check this</em>' : '')], ['How long', j.len || '<em>Not stated</em>'], j.closes ? ['Closes', `<strong>${j.closes}</strong>`] : ['Posted', j.posted], ...(j.pay ? [['Pay', j.pay]] : [])].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
const short = (j) => [j.place, j.len || 'length not stated', j.closes ? `<b class="soon">closes ${j.closes}</b>` : ''].filter(Boolean).join(' · ');

function body(j) {
  const s = step(j), left = JOBS.filter((x) => where(x) !== 'skipped' && guess(x)).length;
  if (s === 'add' || s === 'copy' || s === 'reading') return `<section class="block add"><h2>${s === 'add' ? 'This site only lets people read its job pages' : s === 'copy' ? 'Copy the whole page, then come back' : 'Reading it…'}</h2>
    ${s === 'reading' ? '<p class="bar"><i></i></p>' : `<ol class="how"><li class="${s === 'add' ? 'now' : 'did'}">Open the posting</li><li class="${s === 'copy' ? 'now' : ''}">Press <kbd>⌘A</kbd> then <kbd>⌘C</kbd></li><li>Save it here</li></ol><p class="soft">${s === 'copy' ? 'Mockup: pretend you copied the page, then press the button.' : `The match above is a guess from the title. ${left} jobs need this. After each one, the next opens by itself.`}</p>`}</section>`;
  if (s === 'checking') return check(j);
  if (s === 'filled') return `<section class="block"><h2>The form is open in Chrome</h2><p>11 boxes are filled in from your resume and saved answers. Two are left for you:</p><ul class="todo"><li>Why do you want to work at ${esc(j.co)}?</li><li>Voluntary questions about you. JobPilot never answers these.</li></ul><p class="soft">Look it over and send it there yourself. Then come back here.</p></section>`;
  return `${s === 'making' ? '<section class="block"><h2>Making your resume</h2><p class="bar"><i></i></p><p class="soft">You can keep going through jobs. It will be here when it’s done.</p></section>' : s === 'check' ? '<section class="block"><h2>Your resume is ready</h2><p>Three lines were reworded for this job. Read them before you use it.</p></section>' : s === 'open' ? '<section class="block"><h2>Resume checked</h2><p>JobPilot opens the form in Chrome and fills in what it knows. You press send.</p></section>' : ''}
    ${j.about ? `<p class="about">${esc(j.about)}</p>` : ''}${j.why ? `<div class="why"><section><h2>Why it fits</h2><ul class="yes">${j.why.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section><section><h2>Watch out for</h2>${j.gap.length ? `<ul class="no">${j.gap.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="soft">Nothing found.</p>'}</section></div>` : '<p class="soft">Description saved. In the real app, the reasons come from the text you pasted.</p>'}`;
}
function check(j) {
  return `<section class="check"><h2>Read the marked lines</h2><p class="soft">The checker can miss a made-up claim, so you have the last word. Your own line is under each one.</p><ol>${LINES.map(([n, o], i) => { const mine = st.own[`${j.id}.${i}`];
    return `<li class="${o ? 'new' : ''}"><p>${o && !mine ? `<mark>${esc(n)}</mark>` : esc(o || n)}</p>${o ? `<p class="from">${mine ? 'Using your own line.' : `You wrote: ${esc(o)}`} ${btn('own', mine ? 'Use the new one' : 'Use mine', '', 'text', i)}</p>` : ''}</li>`; }).join('')}</ol></section>`;
}

/* ---------- screens that are not the normal one ---------- */
function special() {
  if (ui.show === 'loading') return `<div class="special"><h1>Looking for jobs</h1><p>Reading 2 job lists. The first ones show up in about a minute, and you can start right away.</p><p class="bar"><i></i></p></div>`;
  if (ui.show === 'empty') return `<div class="special"><h1>You’re through the pile</h1><p>No new jobs right now. JobPilot looks again tomorrow morning.</p>${btn('go', 'Look at the ones you kept', '', 'go', 'kept')}</div>`;
  if (ui.show === 'error') return `<div class="special"><h1>JobPilot can’t reach the internet</h1><p>Your jobs and resumes are safe on this computer. Check your connection, then try again.</p>${btn('normal', 'Try again', '', 'go')}</div>`;
  const S = [['When do you want to start?', ['Summer 2027', 'Fall 2027', 'Winter 2028']], ['Where?', ['Greater Toronto', 'Anywhere in Ontario', 'Anywhere in Canada']], ['How long can you work?', ['Up to 4 months', 'Up to 8 months', 'Any length']]];
  if (!ui.ask) return `<div class="special"><h1>Start with your resume</h1><p>JobPilot only uses what’s true in it. Its text goes to Claude to be organized, and stays on this computer otherwise.</p><button class="drop" data-act="ask" data-val="1">Drop your resume here, or click to choose<small>PDF, Word or text</small></button></div>`;
  if (ui.ask > 3) return '';
  const [t, os] = S[ui.ask - 1];
  return `<div class="special"><p class="soft">Question ${ui.ask} of 3</p><h1>${t}</h1><div class="opts">${os.map((o) => btn('ask', o, '', '', ui.ask + 1)).join('')}</div></div>`;
}
const problem = () => ui.show === 'normal' && ui.place === 'jobs' && !st.done.err ? `<p class="problem"><b>Couldn’t check Lyft’s job page.</b> It may have moved. The other jobs are fine. ${btn('err', 'OK', '', 'text')}</p>` : '';
const find = () => `<input id="find" type="search" placeholder="Search  /" aria-label="Search jobs" value="${esc(ui.find)}">`;
const count = (v) => JOBS.filter((j) => where(j) === v).length;
const views = () => [['new', 'New'], ['kept', 'Kept'], ['skipped', 'Skipped']].map(([v, l]) => `<button data-act="view" data-val="${v}" aria-pressed="${ui.view === v}">${l} <span>${count(v)}</span></button>`).join('');
const ICON = { jobs: '<path d="M3 7h14v10H3zM7 7V4h6v3M3 11h14"/>', applied: '<path d="M2.5 10 17.5 3 13 17l-3-6z"/>', me: '<circle cx="10" cy="6.5" r="3.5"/><path d="M3.5 17.5c.6-4 3-5.5 6.500-5.500s5.900 1.500 6.500 5.500"/>' };
const nav = () => `<nav aria-label="Places">${[['jobs', 'Jobs', count('new')], ['applied', 'Applied', needs().length], ['me', 'Me', '']].map(([p, l, n]) => `<button data-act="place" data-val="${p}" ${ui.place === p ? 'aria-current="page"' : ''}><svg viewBox="0 0 20 20">${ICON[p]}</svg><span>${l}</span>${n ? `<i>${n}</i>` : ''}</button>`).join('')}</nav>`;
const none = () => `<div class="special"><h1>${ui.find ? 'Nothing matches that' : ui.view === 'new' ? 'You’re through the pile' : `Nothing ${ui.view} yet`}</h1><p>${ui.find ? 'Try a company name or part of a title.' : ui.view === 'kept' ? 'Press K on a job to keep it for later.' : ui.view === 'skipped' ? 'Jobs you skip wait here, in case you change your mind.' : 'JobPilot looks again tomorrow morning.'}</p></div>`;

/* ---------- Jobs, three ways ---------- */
const head = (j, s) => `<header class="head">${logo(j, s)}<div><h1>${esc(j.title)}</h1><p>${esc(j.co)}</p>${match(j)}</div></header>`;
const JOBSVIEW = {
  a() {
    const v = visible(), j = cur(); let g = -1;
    return `<div class="list"><div class="tools">${find()}<div class="seg">${views()}</div></div><div class="scroll" data-keep="list">${v.map((x) => { const n = groupOf(x), h = n !== g ? `<h2>${GROUPS[g = n][0]}</h2>` : '';
      return `${h}<button class="row" data-act="pick" data-val="${x.id}" data-job="${x.id}" ${x === j ? 'aria-current="true"' : ''}>${logo(x, 36)}<span><b>${esc(x.title)}</b><small>${esc(x.co)} · ${x.place} · ${x.len || 'length not stated'}</small></span><span class="end">${match(x)}${x.closes ? `<small class="soon">${x.closes}</small>` : ''}</span></button>`; }).join('')}</div></div>
      <article class="open">${j ? `<div class="inner">${head(j, 72)}<div class="acts">${mainBtn(j)}${deciding(j)}${more(j)}</div><dl>${facts(j)}</dl>${body(j)}</div>` : none()}</article>`;
  },
  b() {
    const v = visible(), j = cur(), i = v.indexOf(j);
    return `<div class="stage">${j ? `<div class="top"><span>${i + 1} of ${v.length}</span>${btn('list', ui.view === 'new' ? 'See all jobs' : `Looking at ${ui.view}`, '/', 'quiet')}</div>
      <article class="card" data-job="${j.id}"><div class="cardscroll" data-keep="card">${head(j, 104)}<dl>${facts(j)}</dl>${body(j)}</div><footer>${deciding(j)}${more(j)}<span class="gap"></span>${mainBtn(j)}</footer></article>
      <div class="queue" aria-label="Next up"><span>Next</span>${v.slice(i + 1, i + 10).map((x) => `<button data-act="pick" data-val="${x.id}" title="${esc(x.co)}, ${esc(x.title)}" aria-label="${esc(x.co)}, ${esc(x.title)}">${logo(x, 44)}</button>`).join('')}</div>` : `<div class="top"><span></span>${btn('list', 'See all jobs', '/', 'quiet')}</div>${none()}`}</div>
      ${ui.list ? `<aside class="drawer"><div class="tools">${find()}<button class="quiet" data-act="list" aria-label="Close">Close</button></div><div class="seg">${views()}</div><div class="scroll">${v.map((x) => `<button class="row" data-act="pick" data-val="${x.id}" ${x === j ? 'aria-current="true"' : ''}>${logo(x, 36)}<span><b>${esc(x.title)}</b><span class="co">${esc(x.co)}</span></span></button>`).join('')}</div></aside>` : ''}`;
  },
  c() {
    const v = visible(), j = cur();
    return `<div class="wall"><div class="tools"><h1>${ui.view === 'new' ? `${v.length} jobs to look at` : ui.view === 'kept' ? 'Kept for later' : 'Skipped'}</h1><div class="seg">${views()}</div>${find()}</div>
      ${v.length ? `<div class="grid" data-keep="grid">${v.map((x) => `<button class="cell" data-act="open" data-val="${x.id}" data-job="${x.id}" ${x === j ? 'aria-current="true"' : ''}>${logo(x, 60)}<b>${esc(x.title)}</b><span class="co">${esc(x.co)}</span><small>${short(x)}</small>${match(x)}</button>`).join('')}</div>
      ${ui.sheet ? '' : `<div class="dock"><span><b>${esc(j.co)}</b> ${esc(j.title)}</span>${btn('skip', 'Skip', 'S')}${ui.view === 'new' ? btn('keep', 'Keep', 'K') : ''}${btn('open', 'Open', '↵', 'go', j.id)}</div>`}` : none()}</div>
      ${ui.sheet && j ? `<aside class="sheet"><div class="cardscroll" data-keep="sheet">${btn('close', 'Close', 'esc', 'quiet shut')}${head(j, 88)}<dl>${facts(j)}</dl>${body(j)}</div><footer>${mainBtn(j)}<div>${deciding(j)}${more(j)}</div></footer></aside>` : ''}`;
  },
};

/* ---------- Applied ---------- */
const apps = () => [...APPS, ...JOBS].filter((a) => st.apps[a.id]);
const needs = () => apps().filter((a) => a.need && !st.done[a.id]);
const needBox = () => { const n = needs(); return `<section class="needs"><h2>${n.length ? 'Needs you' : 'Nothing needs you today'}</h2>${n.map((a) => `<div>${logo(a, 32)}<p><b>${esc(a.need)}</b><span>${esc(a.co)}</span></p>${btn('did', a.act, '', '', a.id)}</div>`).join('')}</section>`; };
const chip = (a, s, full = true) => `<div class="app" draggable="true" tabindex="0" data-drag="${a.id}" aria-label="${esc(a.co)}, ${esc(a.title)}. Left and right arrows move it">${logo(a, s)}${full ? `<p><b>${esc(a.co)}</b><span>${esc(a.title)}</span><small>${esc(a.stage && a.next && st.apps[a.id] === a.stage ? a.next : `Applied ${a.on || 'today'}`)}</small></p>` : ''}</div>`;
const APPLIED = {
  a: () => `<div class="page wide"><header class="title"><h1>Applied</h1><p class="soft">Drag a job when something changes. Sample applications.</p></header>${needBox()}<div class="board">${STAGES.map(([k, l]) => { const xs = apps().filter((a) => st.apps[a.id] === k); return `<section data-drop="${k}"><h2>${l} <span>${xs.length || ''}</span></h2>${xs.map((a) => chip(a, 36)).join('') || '<p class="hole">Drop one here</p>'}</section>`; }).join('')}</div></div>`,
  b: () => `<div class="page wide"><header class="title"><h1>Applied</h1><p>Slide a logo along its line when something changes. Sample applications.</p></header><div class="sheetcard">${needBox()}<div class="tracks"><div class="trackhead"><span></span><div>${STAGES.map(([, l]) => `<span>${l}</span>`).join('')}</div></div>${apps().map((a) => { const at = STAGES.findIndex(([k]) => k === st.apps[a.id]); return `<div class="track ${at === 4 ? 'over' : ''}"><p><b>${esc(a.co)}</b><span>${esc(a.title)}</span></p><div class="line" style="--at:${at}">${STAGES.map(([k], i) => `<span class="stop ${i < at && at < 4 ? 'past' : ''}" data-drop="${k}" data-for="${a.id}">${i === at ? chip(a, 44, false) : ''}</span>`).join('')}</div></div>`; }).join('')}</div></div></div>`,
  c: () => `<div class="page wide"><header class="title"><h1>Applied</h1><p class="soft">Drag a job to another shelf when something changes. Sample applications.</p></header><div class="split"><div class="shelves">${[...STAGES.slice(0, 4).reverse(), STAGES[4]].map(([k, l]) => { const xs = apps().filter((a) => st.apps[a.id] === k); return `<section data-drop="${k}"><h2>${l}</h2><div>${xs.map((a) => chip(a, 60)).join('') || '<p class="hole">Nothing here yet</p>'}</div></section>`; }).join('')}</div>${needBox()}</div></div>`,
};

/* ---------- Me ---------- */
const line = (t, k, cls = '') => ui.edit === k ? `<input class="edit ${cls}" id="edit" data-k="${k}" value="${esc(st.done['t' + k] ?? t)}">` : `<button class="ln ${cls}" data-act="edit" data-val="${k}">${esc(st.done['t' + k] ?? t)}</button>`;
const resume = () => `<div class="resume"><div class="rh">${line(RESUME.name, 'n', 'nm')}${line(RESUME.contact, 'c')}</div>${RESUME.parts.map(([h, es], p) => `<section><h3>${h}</h3>${es.map((e, i) => `${e.t ? `<div class="ent"><b>${line(e.t, `${p}.${i}t`)}</b><span>${line(e.d, `${p}.${i}d`)}</span></div><div class="org">${line(e.o, `${p}.${i}o`)}</div>` : ''}<ul>${e.b.map((b, n) => `<li>${line(b, `${p}.${i}.${n}`)}</li>`).join('')}</ul>`).join('')}</section>`).join('')}</div>`;
const want = () => { const w = (k, os) => `<select class="want" data-want="${k}" aria-label="${k}">${os.map((o) => `<option ${st.done['w' + k] === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`; return `<p class="sentence">I want ${w('kind', ['internships and co-ops', 'full-time jobs'])} for ${w('term', ['Summer 2027', 'Fall 2027', 'Winter 2028'])} in ${w('place', ['Greater Toronto', 'all of Ontario', 'all of Canada'])}, for ${w('length', ['up to 8 months', 'up to 4 months', 'any length'])}.</p><p class="soft">Jobs that don’t state a length are kept and marked. ${btn('note', 'More choices', '', 'text', 'Fields, hidden companies and followed companies open here')}</p>`; };
const credit = () => `<p class="soft credit">Jobs come from <a href="https://coawp.com" target="_blank" rel="noreferrer">coawp.com</a> (CC BY 4.0, reformatted) and <a href="https://github.com/SimplifyJobs/Summer2027-Internships" target="_blank" rel="noreferrer">SimplifyJobs</a>.</p>`;
const answers = () => `<dl class="answers">${ANSWERS.map(([k, v], i) => `<div><dt>${k}</dt><dd>${line(v, 'a' + i)}</dd></div>`).join('')}</dl>`;
const email = () => `<p>Gmail isn’t connected. JobPilot can watch for replies from companies you applied to. It only reads, and never sends or deletes.</p>${btn('note', 'Connect Gmail', '', '', 'Gmail setup opens here')}`;
const saved = () => `<span class="saved" role="status">${ui.saved}</span>`;
const upload = () => btn('note', 'Use a new resume file', '', '', 'Choose a file here');
const ME = {
  a: () => `<div class="page wide"><header class="title"><h1>Me</h1>${saved()}</header><div class="mecols"><section><p class="soft">Click any line to change it. ${upload()}</p>${resume()}</section><div class="side"><section><h2>What I’m looking for</h2>${want()}</section><section><h2>Saved answers</h2>${answers()}</section><section><h2>Email</h2>${email()}</section>${credit()}</div></div></div>`,
  b: () => `<div class="page wide"><header class="title"><h1>Me</h1>${saved()}</header><div class="sheetcard me"><div class="tabs" role="tablist">${[['resume', 'My resume'], ['want', 'Looking for'], ['answers', 'Saved answers'], ['email', 'Email']].map(([k, l]) => `<button role="tab" aria-selected="${ui.me === k}" data-act="me" data-val="${k}">${l}</button>`).join('')}</div><div class="panel">${{ resume: () => `<p class="soft">Click any line to change it. ${upload()}</p>${resume()}`, want: () => want() + credit(), answers, email }[ui.me]()}</div></div></div>`,
  c: () => `<div class="page wide"><header class="title band">${want()}</header><div class="mecols"><div class="side"><section><h2>Saved answers</h2>${answers()}</section><section><h2>Email</h2>${email()}</section>${credit()}</div><section><p class="soft">Click any line to change it. ${saved()} ${upload()}</p>${resume()}</section></div></div>`,
};

/* ---------- frame ---------- */
const KEYS = [['↑ ↓', 'Move through jobs'], ['↵', 'Do the main button'], ['S', 'Skip'], ['K', 'Keep for later'], ['U', 'Undo'], ['/', 'Search'], ['?', 'Show these keys']];
function draw() {
  const scroll = Object.fromEntries($$('[data-keep]').map((e) => [e.dataset.keep + st.sel * (e.dataset.keep.match(/card|sheet/) ? 1 : 0), e.scrollTop]));
  const was = document.activeElement?.id, caret = document.activeElement?.selectionStart, f = document.activeElement?.dataset?.drag;
  document.documentElement.dataset.theme = ui.theme; document.body.className = `look-${ui.look} at-${ui.place}`;
  $('#picker').innerHTML = `<b>Mockup</b><span class="seg">${Object.entries(NAMES).map(([k, n]) => `<button data-act="look" data-val="${k}" aria-pressed="${ui.look === k}">${n}</button>`).join('')}</span><span class="gap"></span><label>Show <select id="show">${[['normal', 'Everyday'], ['first', 'First time'], ['loading', 'Loading'], ['empty', 'No jobs'], ['error', 'Problem']].map(([k, l]) => `<option value="${k}" ${ui.show === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label><button data-act="theme">${ui.theme === 'dark' ? 'Light' : 'Dark'}</button><button data-act="reset">Start over</button>`;
  const off = ui.show !== 'normal' && ui.place === 'jobs';
  $('#app').innerHTML = `${ui.show === 'first' ? '<div class="frame bare">' : `<div class="frame"><aside class="bar-side"><strong>JobPilot</strong>${nav()}<button class="help" data-act="keys" aria-label="Keyboard keys">Keys <kbd>?</kbd></button></aside>`}<main class="${off ? 'off' : ''}">${problem()}<div class="mainin">${off ? special() : ui.place === 'jobs' ? JOBSVIEW[ui.look]() : (ui.place === 'applied' ? APPLIED : ME)[ui.look]()}</div></main></div>${ui.keys ? `<div class="veil" data-act="keys"><div class="keys" role="dialog" aria-label="Keyboard keys"><h2>Keys</h2>${KEYS.map(([k, l]) => `<p><kbd>${k}</kbd>${l}</p>`).join('')}</div></div>` : ''}`;
  $$('[data-keep]').forEach((e) => { e.scrollTop = scroll[e.dataset.keep + st.sel * (e.dataset.keep.match(/card|sheet/) ? 1 : 0)] || 0; });
  if (was && was !== 'show') { const e = document.getElementById(was); if (e) { e.focus(); if (caret != null && e.setSelectionRange) e.setSelectionRange(caret, caret); } }
  if (f) $(`[data-drag="${f}"]`)?.focus();
  if (ui.edit && was !== 'edit') $('#edit')?.focus();
  $('[aria-current="true"][data-job]')?.scrollIntoView({ block: 'nearest' });
  history.replaceState(null, '', `#look=${ui.look}&place=${ui.place}&show=${ui.show}&theme=${ui.theme}`);
}
let toastT;
function toast(text, undo = true) { const t = $('#toast'); t.innerHTML = `<span>${esc(text)}</span>${undo ? btn('undo', 'Undo', 'U') : ''}`; t.className = 'up'; clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; t.innerHTML = ''; }, 6000); }

/* ---------- actions ---------- */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
function leave(j, to, words) {
  keep(); const next = nextAfter(j.id), el = $(`[data-job="${j.id}"]`), done = () => { st.at[j.id] = to; if (to === 'applied') st.apps[j.id] = 'applied'; st.sel = next; ui.menu = false; draw(); toast(words); };
  if (!el || calm || !el.animate) return done();
  const ghost = el.getBoundingClientRect(), copy = el.cloneNode(true); done();
  copy.classList.add('ghost'); copy.removeAttribute('data-job'); copy.inert = true; Object.assign(copy.style, { left: ghost.left + 'px', top: ghost.top + 'px', width: ghost.width + 'px', height: ghost.height + 'px' });
  $('main').append(copy); const x = to === 'skipped' ? -60 : 60;
  copy.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${x}px)` }], { duration: 170, easing: 'ease-out' }).onfinish = () => copy.remove();
}
const wait = (id, from, to, ms, after) => { st.step[id] = from; draw(); setTimeout(() => { if (st.step[id] !== from) return; st.step[id] = to; after?.(); draw(); }, ms); };
const ACT = {
  look: (v) => { ui.look = v; ui.sheet = false; ui.list = false; }, theme: () => { ui.theme = ui.theme === 'dark' ? 'light' : 'dark'; }, reset: () => { location.hash = ''; location.reload(); },
  place: (v) => { ui.place = v; ui.menu = false; ui.edit = null; }, view: (v) => { ui.view = v; ui.sheet = false; }, me: (v) => { ui.me = v; }, keys: () => { ui.keys = !ui.keys; }, menu: () => { ui.menu = !ui.menu; }, list: () => { ui.list = !ui.list; if (!ui.list) ui.find = ''; },
  pick: (v) => { st.sel = +v; ui.menu = false; ui.list = false; }, open: (v) => { st.sel = +v; ui.sheet = true; ui.menu = false; }, close: () => { ui.sheet = false; },
  normal: () => { ui.show = 'normal'; }, go: (v) => { ui.show = 'normal'; ui.view = v; }, err: () => { st.done.err = 1; }, note: (v) => { ui.menu = false; toast(v, false); },
  ask: (v) => { ui.ask = +v; if (ui.ask > 3) { ui.show = 'normal'; ui.ask = 0; toast('25 jobs found for Summer 2027', false); } },
  skip: () => { const j = cur(); if (j && where(j) !== 'skipped') { leave(j, 'skipped', `Skipped ${j.co}`); return 1; } }, keep: () => { const j = cur(); if (j && where(j) === 'new') { leave(j, 'kept', `Kept ${j.co}`); return 1; } },
  restore: () => { const j = cur(); leave(j, 'new', `${j.co} is back in New`); return 1; }, applied: () => { const j = cur(); leave(j, 'applied', `${j.co} moved to Applied`); return 1; },
  back: () => { st.step[cur().id] = 'checking'; ui.menu = false; }, own: (i) => { const k = `${cur().id}.${i}`; keep(); st.own[k] = !st.own[k]; },
  main: () => {
    const j = cur(); if (!j) return; const s = step(j), id = j.id; ui.menu = false;
    if (s === 'add') st.step[id] = 'copy';
    else if (s === 'copy') { const next = visible().filter((x) => x.id !== id && guess(x))[0]; keep(); wait(id, 'reading', 'make', 900, () => { if (next && st.sel === id) { st.sel = next.id; toast(`${j.co} saved. Next: ${next.co}`); } else toast(`${j.co} saved`); }); return 1; }
    else if (s === 'make') { wait(id, 'making', 'check', 1600, () => { if (st.sel !== id) toast(`Your ${j.co} resume is ready`, false); }); return 1; }
    else if (s === 'check') st.step[id] = 'checking'; else if (s === 'checking') { keep(); st.step[id] = 'open'; toast('Resume checked'); } else if (s === 'open') st.step[id] = 'filled'; else if (s === 'filled') return ACT.applied();
  },
  undo: () => { if (!past.length) return toast('Nothing to undo', false); st = JSON.parse(past.pop()); for (const k in st.step) if (st.step[k] === 'reading') st.step[k] = 'copy'; else if (st.step[k] === 'making') st.step[k] = 'make'; toast('Undone', false); },
  did: (v) => { const a = APPS.find((x) => x.id === +v); keep(); st.done[v] = 1; if (a.mail) st.apps[v] = a.mail; toast(`${a.co}: done`); }, edit: (v) => { ui.edit = v; },
};
function run(act, val) { if (ACT[act] && !ACT[act](val)) draw(); }
function move(id, stage) { if (st.apps[id] === stage) return; keep(); st.apps[id] = stage; const a = apps().find((x) => x.id === +id); draw(); toast(`${a.co} moved to ${STAGES.find(([k]) => k === stage)[1]}`); }

document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (!b) { if (ui.menu) { ui.menu = false; draw(); } return; } if (b.classList.contains('veil') && e.target !== b) return; if (e.detail) b.blur(); run(b.dataset.act, b.dataset.val); });
document.addEventListener('input', (e) => { if (e.target.id === 'find') { ui.find = e.target.value; draw(); } if (e.target.id === 'edit') { st.done['t' + e.target.dataset.k] = e.target.value; $('.saved').textContent = 'Saved'; ui.saved = 'Saved'; } });
document.addEventListener('change', (e) => { const t = e.target; if (t.id === 'show') { ui.show = t.value; ui.place = 'jobs'; ui.ask = 0; t.blur(); draw(); } if (t.dataset.want) { keep(); st.done['w' + t.dataset.want] = t.value; ui.saved = 'Saved'; draw(); toast('Saved. Looking for jobs that fit.'); } });
document.addEventListener('focusout', (e) => { if (e.target.id === 'edit' && ui.edit) setTimeout(() => { if (document.activeElement?.id !== 'edit' && ui.edit) { ui.edit = null; draw(); } }, 120); });
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return; const t = e.target, typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName);
  if (e.key === 'Escape') { if (typing) t.blur(); ui.keys = ui.menu = ui.sheet = ui.list = false; ui.find = ''; ui.edit = null; return draw(); }
  if (t.id === 'edit' && e.key === 'Enter') { ui.edit = null; return draw(); }
  if (typing && !(t.id === 'find' && /Arrow(Up|Down)|Enter/.test(e.key))) return;
  if (t.dataset.drag && /Arrow(Left|Right)/.test(e.key)) { e.preventDefault(); const i = STAGES.findIndex(([k]) => k === st.apps[t.dataset.drag]) + (e.key === 'ArrowRight' ? 1 : -1); if (STAGES[i]) move(t.dataset.drag, STAGES[i][0]); return; }
  if (e.key === '?') return run('keys'); if (e.key.toLowerCase() === 'u') return run('undo');
  if (ui.place !== 'jobs' || ui.show !== 'normal') return;
  if (e.key === '/') { e.preventDefault(); if (ui.look === 'b' && !ui.list) run('list'); return $('#find')?.focus(); }
  const v = visible(), i = v.indexOf(cur()), go = (n) => { e.preventDefault(); const x = v[Math.max(0, Math.min(v.length - 1, i + n))]; if (x) { st.sel = x.id; ui.menu = false; draw(); } };
  const cols = ui.look === 'c' && $('.grid') ? getComputedStyle($('.grid')).gridTemplateColumns.split(' ').length : 1;
  if (e.key === 'ArrowDown') return go(cols); if (e.key === 'ArrowUp') return go(-cols); if (e.key === 'ArrowRight') return go(1); if (e.key === 'ArrowLeft') return go(-1);
  if (e.key.toLowerCase() === 's') return run('skip'); if (e.key.toLowerCase() === 'k') return run('keep');
  if (e.key === 'Enter' && (!/BUTTON|A/.test(t.tagName) || t.id === 'find')) { e.preventDefault(); if (ui.look === 'c' && !ui.sheet) return run('open', st.sel); run('main'); }
});
let drag = null;
document.addEventListener('dragstart', (e) => { const d = e.target.closest?.('[data-drag]'); if (d) { drag = d.dataset.drag; e.dataTransfer.setData('text/plain', drag); e.dataTransfer.effectAllowed = 'move'; document.body.classList.add('dragging'); } });
const zone = (e) => { const z = e.target.closest?.('[data-drop]'); return z && drag && (!z.dataset.for || z.dataset.for === drag) ? z : null; };
document.addEventListener('dragover', (e) => { $$('.over-me').forEach((x) => x.classList.remove('over-me')); const z = zone(e); if (z) { e.preventDefault(); z.classList.add('over-me'); } });
document.addEventListener('drop', (e) => { const z = zone(e); if (z) { e.preventDefault(); const id = drag; drag = null; move(id, z.dataset.drop); } });
document.addEventListener('dragend', () => { drag = null; document.body.classList.remove('dragging'); $$('.over-me').forEach((x) => x.classList.remove('over-me')); });
if (q.has('sel')) st.sel = +q.get('sel'); if (q.has('step')) st.step[st.sel] = q.get('step'); if (q.has('me')) ui.me = q.get('me');
draw();
