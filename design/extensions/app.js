{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = n => n.replace(/^@/, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9\u00c0-\uffff]+/g, ' ').trim();
const cat = window.CATALOG, byName = Object.fromEntries(cat.map(x => [x.n, x])), bySlug = Object.fromEntries(cat.map(x => [slug(x.n), x]));
const main = $('#main'), clone = x => JSON.parse(JSON.stringify(x));

// Sample boat. `s` is what the extension says about itself.
const boat = {
  'signalk-barograph': { on: 1, v: '0.9.10', bad: 'Can’t reach its database. Trying again every minute.' },
  '@signalk/freeboard-sk': { on: 1, v: '3.6.0', s: 'Running' },
  'signalk-ais-statistics': { on: 1, v: '0.7.2', s: 'Running, 21 targets tracked' },
  'signalk-derived-data': { on: 1, v: '1.48.0', s: 'Running' },
  'hoekens-anchor-alarm': { on: 1, v: '2.13.3', s: 'Anchor is up' },
  '@mxtommy/kip': { on: 1, v: '4.8.4', s: 'Running' },
  'signalk-to-nmea2000': { on: 1, v: '2.24.0', s: 'Sending 4 kinds of message' },
  'signalk-tides': { on: 1, v: '2.4.0', s: 'Running' },
  'signalk-ais-target-prioritizer': { on: 0, v: '0.4.17' },
  'signalk-anchoralarm-plugin': { on: 0, v: '2.0.1' },
  '@signalk/course-provider': { on: 1, v: byName['@signalk/course-provider']?.v, s: 'Running' },
  '@signalk/resources-provider': { on: 1, v: byName['@signalk/resources-provider']?.v, s: 'Running' },
  '@signalk/instrumentpanel': { on: 0, v: byName['@signalk/instrumentpanel']?.v },
  '@signalk/charts-plugin': { on: 0, v: byName['@signalk/charts-plugin']?.v || '1' },
};
for (const n in boat) if (!byName[n]) delete boat[n];
const aisDefaults = Object.fromEntries(Object.entries(AIS_SCHEMA.properties).map(([k, p]) => [k, p.default]));
const n2kDefaults = Object.fromEntries(N2K.map((m, i) => [i, { enabled: /^(Heading|Location|Wind \(|Depth)/.test(m.title), resend: 0, resendTime: 30, src: {} }]));
const saved = { 'signalk-ais-statistics': clone(aisDefaults), 'signalk-to-nmea2000': clone(n2kDefaults) };
const pending = [];
let draft = null, q = '', sort = 'best', group = '', shown = 30, tab = 'settings', showOff = false, find = '', changedOnly = false, errors = {}, open = new Set();

const icon = x => x.i ? `<img class="icon" src="icons/${slug(x.n)}.webp" alt="">` : `<span class="icon" aria-hidden="true">${esc(x.t[0].toUpperCase())}</span>`;
const days = d => { const n = Math.max(0, Math.round((Date.parse('2026-12-20') - Date.parse(d)) / 864e5)); return n < 1 ? 'today' : n < 2 ? 'yesterday' : n < 14 ? `${n} days ago` : n < 60 ? `${Math.round(n / 7)} weeks ago` : n < 730 ? `${Math.round(n / 30)} months ago` : `${Math.floor(n / 365)} years ago`; };
const hasUpdate = n => boat[n] && boat[n].v !== byName[n].v;
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 2600); };

function ask(title, body, yes, fn) {
  const d = $('#dialog');
  d.innerHTML = `<h2>${title}</h2>${body}<div class="btns"><button data-no>Cancel</button><button class="primary" data-yes>${yes}</button></div>`;
  $('[data-no]', d).onclick = () => d.close();
  $('[data-yes]', d).onclick = () => { d.close(); fn(); };
  d.showModal();
}

/* Landing page */
function row(n) {
  const x = byName[n], b = boat[n];
  const line = pending.includes(n) ? (b.fresh ? 'Installed. Restart to finish.' : 'Updated. Restart to finish.') : b.bad && b.on ? b.bad : b.on ? b.s : 'Off';
  return `<li class="row">${icon(x)}<div><a class="name" href="#x-${slug(n)}">${esc(x.t)}</a><p class="${b.bad && b.on ? 'bad' : ''}">${esc(line)}</p></div><div class="act">${x.a && b.on ? `<button data-app="${esc(n)}" aria-label="Open ${esc(x.t)}">Open</button>` : ''}</div></li>`;
}
function home() {
  const all = Object.keys(boat).sort((a, b) => byName[a].t.localeCompare(byName[b].t));
  const bad = all.filter(n => boat[n].on && boat[n].bad), on = all.filter(n => boat[n].on && !boat[n].bad), off = all.filter(n => !boat[n].on && !boat[n].fresh), fresh = all.filter(n => boat[n].fresh && !boat[n].on);
  const ups = all.filter(n => hasUpdate(n));
  const sec = (t, l) => l.length ? `<section><h2>${t}</h2><ul class="rows">${l.map(row).join('')}</ul></section>` : '';
  main.innerHTML = `<div class="head"><h1 tabindex="-1">Extensions</h1><a class="btn primary" href="#add">Add extension</a></div>
  ${sec('Needs attention', bad)}${sec('Just installed', fresh)}
  ${ups.length ? `<section><div class="state" style="margin:0"><div><h3>${ups.length} update${ups.length > 1 ? 's' : ''} available</h3><p class="soft">${ups.map(n => esc(byName[n].t)).join(', ')}</p></div><button id="upall">Update all</button></div></section>` : ''}
  ${sec('On', on)}
  ${off.length ? `<section><h2>Off</h2><ul class="rows">${off.map(row).join('')}</ul></section>` : ''}`;
  $('#upall')?.addEventListener('click', () => { ups.forEach(n => { boat[n].v = byName[n].v; if (!pending.includes(n)) pending.push(n); }); render(); bar(); toast('Updates installed'); });
}

/* Add extension */
const jobs = [['See charts', 'chart plotter'], ['Show instruments on a tablet', 'instrument'], ['Watch the anchor', 'anchor alarm'], ['Connect Victron equipment', 'victron'], ['See tides and currents', 'tide'], ['Record and graph history', 'history']];
const hay = cat.map(x => ({ x, t: ' ' + norm(x.t + ' ' + x.n), d: ' ' + norm(x.d), k: ' ' + norm(x.k + ' ' + x.c.join(' ')) }));
function results() {
  const w = norm(q).split(' ').filter(Boolean), l = [];
  for (const h of hay) {
    if (group && !h.x.c.includes(group)) continue;
    let s = h.x.r / 12, ok = true;
    for (const t of w) { const p = ' ' + t.replace(/s$/, ''); const a = h.t.includes(p) ? 12 : h.k.includes(p) ? 6 : h.d.includes(p) ? 3 : 0; if (!a) { ok = false; break; } s += a; }
    if (ok) l.push([s, h.x]);
  }
  return l.sort(sort === 'new' ? (a, b) => b[1].u.localeCompare(a[1].u) : sort === 'name' ? (a, b) => a[1].t.localeCompare(b[1].t) : (a, b) => b[0] - a[0]).map(a => a[1]);
}
const getBtn = x => boat[x.n] ? `<a class="btn" href="#x-${slug(x.n)}" aria-label="${esc(x.t)} is installed">Installed</a>` : `<button data-get="${esc(x.n)}" aria-label="Install ${esc(x.t)}">Install</button>`;
function list() {
  const l = results();
  $('#count').textContent = `${l.length} extension${l.length === 1 ? '' : 's'}`;
  $('#jobs').hidden = !!(q || group);
  $('#list').innerHTML = l.length ? `<ul class="rows cat">${l.slice(0, shown).map(x => `<li class="row">${icon(x)}<div><a class="name" href="#x-${slug(x.n)}">${esc(x.t)}</a><p>${esc(x.d || 'No description')}</p><p class="meta">${x.c.length ? esc(x.c.join(', ')) + '. ' : ''}Updated ${days(x.u)}</p></div><div class="act">${getBtn(x)}</div></li>`).join('')}</ul>${l.length > shown ? '<div class="more"><button id="more">Show more</button></div>' : ''}` : `<p>Nothing matches “${esc(q)}”${group ? ` in ${esc(group)}` : ''}. Try fewer or simpler words.</p>`;
  $('#more')?.addEventListener('click', () => { shown += 30; list(); });
}
function add() {
  const cs = [...new Set(cat.flatMap(x => x.c))].sort();
  main.innerHTML = `<a class="back" href="#home">‹ Extensions</a><div class="head"><h1 tabindex="-1">Add an extension</h1></div>
  <input class="search" id="q" type="search" placeholder="What do you want to do?" aria-label="Search extensions" value="${esc(q)}">
  <div class="filters"><select id="group" aria-label="Category"><option value="">All categories</option>${cs.map(c => `<option${c === group ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select><select id="sort" aria-label="Sort">${[['best', 'Best match'], ['new', 'Recently updated'], ['name', 'Name']].map(([v, t]) => `<option value="${v}"${v === sort ? ' selected' : ''}>${t}</option>`).join('')}</select><span class="soft small" id="count" aria-live="polite"></span></div>
  <div id="jobs" class="jobs" style="margin-bottom:var(--s6)">${jobs.map(([t, s]) => `<button data-job="${s}">${t}</button>`).join('')}</div><div id="list"></div>`;
  $('#q').oninput = e => { q = e.target.value; shown = 30; list(); };
  $('#group').onchange = e => { group = e.target.value; shown = 30; list(); };
  $('#sort').onchange = e => { sort = e.target.value; list(); };
  $$('[data-job]').forEach(b => b.onclick = () => { q = b.dataset.job; $('#q').value = q; list(); $('#q').focus(); });
  list();
}

/* One extension */
const facts = { compatible: ['Installs without problems', 'Fails to install'], loads: ['Loads on a current server', 'Doesn’t load on a current server'], activates: ['Starts with its default settings', 'Needs settings before it can start'], tested: ['Has tests, and they pass', 'Its own tests are failing'], audit: ['No known security problems', 'Has known security problems'] };
const words = x => Object.entries(facts).filter(([k]) => x.ch[k] && !(k === 'tested' && x.ch[k] === 'warn')).map(([k, [y, n]]) => `<li>${x.ch[k] === 'ok' ? y : `<strong>${n}</strong>`}</li>`).join('');
function about(x, b) {
  return `<dl class="facts"><dt>Version</dt><dd>${esc(b ? b.v : x.v)}</dd><dt>Last updated</dt><dd>${days(x.u)}</dd><dt>Package</dt><dd>${esc(x.n)}</dd>${x.g ? `<dt>Source and help</dt><dd><a href="${esc(x.g)}" rel="noopener">${esc(x.g.replace('https://', ''))}</a></dd>` : ''}<dt>Automated checks</dt><dd><ul class="checks" style="margin-top:-8px">${words(x)}</ul></dd></dl>
  ${x.w.filter(n => byName[n]).length ? `<section><h2>Works well with</h2><ul class="rows">${x.w.filter(n => byName[n]).slice(0, 4).map(n => { const y = byName[n]; return `<li class="row">${icon(y)}<div><a class="name" href="#x-${slug(n)}">${esc(y.t)}</a><p>${esc(y.d)}</p></div><div class="act">${getBtn(y)}</div></li>`; }).join('')}</ul></section>` : ''}
  ${b ? '<section><button id="remove">Remove extension</button></section>' : ''}`;
}
function ext(x) {
  const b = boat[x.n], wait = pending.includes(x.n), from = b && !b.fresh ? ['#home', 'Extensions'] : ['#add', 'Add an extension'];
  let h = `<a class="back" href="${from[0]}">‹ ${from[1]}</a><div class="id">${icon(x)}<div><h1 tabindex="-1">${esc(x.t)}</h1><p class="soft">${esc(x.d)}</p></div><div class="acts">${!b ? `<button class="primary" data-get="${esc(x.n)}">Install</button>` : b.on && x.a ? `<button data-app="${esc(x.n)}">Open</button>` : ''}</div></div>`;
  if (!b) { main.innerHTML = h + about(x); return; }
  h += wait && b.fresh ? `<div class="state"><div><h3>Installed. Restart to finish.</h3><p class="soft">You’ll come back here to set it up.</p></div><button class="primary" data-restart>Restart</button></div>`
    : `<div class="state"><div><h3 id="onlabel" class="${b.on && b.bad ? 'bad' : ''}">${b.starting ? 'Starting…' : b.on ? esc(b.bad || b.s) : 'Off'}</h3>${b.on ? '' : `<p class="soft">${b.fresh ? 'Check the settings below, then turn it on.' : 'Its settings are kept.'}</p>`}</div><input type="checkbox" role="switch" class="switch" id="on" aria-label="${esc(x.t)}" ${b.on ? 'checked' : ''}></div>`;
  if (hasUpdate(x.n)) h += `<div class="state" style="margin-top:var(--s3)"><div><h3>Version ${esc(x.v)} is available</h3><p class="soft">You have ${esc(b.v)}.</p></div><button id="up">Update</button></div>`;
  h += `<div class="tabs" role="tablist">${[['settings', 'Settings'], ['activity', 'Activity'], ['about', 'About']].map(([k, t]) => `<button role="tab" aria-selected="${k === tab}" data-tab="${k}">${t}</button>`).join('')}</div><div id="panel" role="tabpanel"></div>`;
  main.innerHTML = h;
  $('#on')?.addEventListener('change', e => {
    b.on = +e.target.checked; if (b.on) { b.starting = 1; b.s = b.s || 'Running'; setTimeout(() => { b.starting = 0; if (location.hash === '#x-' + slug(x.n)) { const l = $('#onlabel'); if (l && b.on) l.textContent = b.bad || b.s; } }, 1200); }
    delete b.fresh; ext(x); $('#on').focus();
  });
  $('#up')?.addEventListener('click', () => { b.v = x.v; if (!wait) pending.push(x.n); ext(x); bar(); toast('Update installed'); });
  $$('[data-tab]').forEach(t => t.onclick = () => { tab = t.dataset.tab; $$('[data-tab]').forEach(o => o.setAttribute('aria-selected', o === t)); panel(x, b); });
  panel(x, b);
}
function panel(x, b) {
  const p = $('#panel');
  if (tab === 'about') { p.innerHTML = about(x, b); $('#remove').onclick = () => ask(`Remove ${esc(x.t)}?`, '<p>It stops after the next restart.</p><label><input type="checkbox" checked> Keep its settings in case I install it again</label>', 'Remove', () => { delete boat[x.n]; const i = pending.indexOf(x.n); if (i >= 0) pending.splice(i, 1); location.hash = '#home'; bar(); toast(`${x.t} removed`); }); }
  else if (tab === 'activity') p.innerHTML = `<ul class="log" style="margin-top:var(--s4)">${(b.on ? b.bad ? [['10:42', b.bad, 1], ['10:41', b.bad, 1], ['08:15', 'Connected to its database'], ['08:15', 'Started']] : [['08:16', b.s], ['08:15', 'Started']] : [['08:15', 'Not turned on']]).map(([t, m, e]) => `<li><span class="soft">${t}</span><span class="${e ? 'bad' : ''}">${esc(m)}</span></li>`).join('')}</ul><div class="field bool"><div><label for="dbg">Record more detail</label><p class="help">Turn this on while tracking down a problem, then turn it off.</p></div><div><input class="switch" role="switch" type="checkbox" id="dbg"></div></div>`;
  else if (!saved[x.n]) p.innerHTML = `<p class="soft" style="margin-top:var(--s5)">This mockup has settings for two extensions: <a href="#x-signalk-ais-statistics">AIS Statistics</a> and <a href="#x-signalk-to-nmea2000">${esc(byName['signalk-to-nmea2000'].t)}</a>.</p>`;
  else settings(x);
}

/* Settings, drawn from each extension's own schema */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isN2k = x => x.n === 'signalk-to-nmea2000';
const changes = n => draft ? Object.keys(draft).filter(k => !same(draft[k], saved[n][k])) : [];
function fieldParts(k, p) { // "Propagation alert: duration (minutes)" gives a section, a label and a unit
  let t = p.title, sec = 'General', unit = '';
  const c = t.match(/^([^:]{3,40}): (.+)$/); if (c) { sec = c[1]; t = c[2][0].toUpperCase() + c[2].slice(1); }
  const u = p.type === 'number' && t.match(/^(.*) \(([^)]+)\)$/); if (u) { const i = u[2].lastIndexOf(', '); if (!/H3/.test(u[2])) { t = u[1]; unit = u[2].slice(i + 1).trim(); } }
  return { sec, t, unit };
}
function field(k, p) {
  const { t, unit } = fieldParts(k, p), v = draft[k], id = 'f-' + k, e = errors[k];
  const long = p.description && p.description.length > 150, cut = long ? p.description.slice(0, p.description.lastIndexOf(' ', 130)).replace(/[.,;]$/, '') + '… ' : p.description;
  const help = p.description ? `<p class="help" id="${id}-h">${open.has(k) || !long ? esc(p.description) + ' ' : esc(cut)}${long && !open.has(k) ? `<button class="link" data-more="${k}" aria-label="More about ${esc(t)}">More</button>` : ''}</p>` : '';
  let c;
  if (p.type === 'boolean') c = `<input type="checkbox" role="switch" class="switch" id="${id}" data-k="${k}" ${v ? 'checked' : ''}>`;
  else if (p.enum) c = `<div class="unit"><select id="${id}" data-k="${k}">${p.enum.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>${unit ? `<span>${esc(unit)}</span>` : ''}</div>`;
  else if (p.type === 'array' && p.items.enum) c = p.items.enum.map(o => `<label style="display:flex;gap:12px;align-items:center;min-height:32px;font-weight:400"><input type="checkbox" data-set="${k}" value="${esc(o)}" ${v.includes(o) ? 'checked' : ''}>${esc(o[0].toUpperCase() + o.slice(1))}</label>`).join('');
  else if (p.type === 'array') c = v.map((o, i) => `<div class="item"><input aria-label="${esc(t)} ${i + 1}" data-arr="${k}" data-i="${i}" value="${esc(o)}"><button data-del="${k}" data-i="${i}" aria-label="Remove ${esc(o || 'empty item')}">×</button></div>`).join('') + (p.maxItems && v.length >= p.maxItems ? '' : `<button data-plus="${k}">Add</button>`);
  else c = `<div class="unit"><input id="${id}" data-k="${k}" inputmode="decimal" class="${e ? 'invalid' : ''}" aria-invalid="${!!e}" aria-describedby="${id}-h ${id}-e" value="${esc(v)}">${unit ? `<span>${esc(unit)}</span>` : ''}</div>`;
  return `<div class="field ${p.type === 'boolean' ? 'bool' : ''}"><div>${p.type === 'array' ? `<span class="lab">${esc(t)}</span>` : `<label for="${id}">${esc(t)}</label>`}${help}</div><div>${c}${e ? `<p class="err" id="${id}-e">${esc(e)}</p>` : ''}</div></div>`;
}
function settings(x) {
  if (!draft) { draft = clone(saved[x.n]); errors = {}; }
  $('#panel').innerHTML = `<div class="tools"><input type="search" id="find" placeholder="Find a setting" aria-label="Find a setting" value="${esc(find)}"><label><input type="checkbox" id="co" ${changedOnly ? 'checked' : ''}> ${isN2k(x) ? 'Only turned on' : 'Only changed from default'}</label></div><div id="fields"></div><div class="savebar" id="save" hidden></div>`;
  $('#find').oninput = e => { find = e.target.value; fields(x); };
  $('#co').onchange = e => { changedOnly = e.target.checked; fields(x); };
  fields(x);
}
function fields(x) {
  const f = norm(find), hit = s => !f || f.split(' ').every(w => norm(s).includes(w)); let h = '';
  if (isN2k(x)) {
    const l = N2K.map((m, i) => [m, i]).filter(([m, i]) => hit(m.title + ' ' + m.paths.join(' ')) && (!changedOnly || draft[i].enabled));
    h = l.length ? `<section><h2>Messages to send to NMEA 2000</h2><div class="rows">${l.map(([m, i]) => { const d = draft[i], o = open.has('m' + i);
      return `<div class="msgrow"><button data-exp="${i}" aria-expanded="${o}"><span class="chev" aria-hidden="true">›</span><span>${esc(m.title)}</span></button><input type="checkbox" role="switch" class="switch" data-n2k="${i}" aria-label="${esc(m.title)}" ${d.enabled ? 'checked' : ''}></div>${o ? `<div class="sub"><div class="field"><div><label for="r${i}">Resend every</label><p class="help">0 sends only when the value changes.</p></div><div class="unit" style="flex-direction:row"><input id="r${i}" data-p="${i}" data-f="resend" inputmode="numeric" value="${esc(d.resend)}"><span>seconds</span></div></div><div class="field"><div><label for="t${i}">Keep resending for</label></div><div class="unit" style="flex-direction:row"><input id="t${i}" data-p="${i}" data-f="resendTime" inputmode="numeric" value="${esc(d.resendTime)}"><span>seconds</span></div></div>${m.paths.map((p, j) => `<div class="field"><div><label for="s${i}-${j}">Only use data from</label><p class="help">For ${esc(p)}</p></div><div><input id="s${i}-${j}" data-src="${i}" data-path="${esc(p)}" placeholder="Any source" value="${esc(d.src[p] || '')}"></div></div>`).join('')}</div>` : ''}`; }).join('')}</div></section>` : '';
  } else {
    const secs = {};
    for (const [k, p] of Object.entries(AIS_SCHEMA.properties)) if (hit(p.title + ' ' + p.description) && (!changedOnly || !same(draft[k], aisDefaults[k]))) (secs[fieldParts(k, p).sec] ||= []).push([k, p]);
    h = Object.entries(secs).map(([s, l]) => `<section><h2>${esc(s)}</h2><div class="rows">${l.map(([k, p]) => field(k, p)).join('')}</div></section>`).join('');
  }
  $('#fields').innerHTML = h || `<p class="soft" style="margin-top:var(--s5)">${f ? `No setting matches “${esc(find)}”.` : 'Every setting is at its default.'}</p>`;
  wire(x); savebar(x);
}
function wire(x) {
  const R = $('#fields'), re = () => { const id = document.activeElement?.id; fields(x); if (id) document.getElementById(id)?.focus(); };
  $$('[data-k]', R).forEach(e => e.oninput = () => { const k = e.dataset.k, p = AIS_SCHEMA.properties[k]; draft[k] = p.type === 'boolean' ? e.checked : p.type === 'number' ? (e.value.trim() === '' || isNaN(e.value) ? e.value : +e.value) : e.value; if (errors[k]) { const m = check(k); if (!m) { delete errors[k]; e.classList.remove('invalid'); $(`#f-${k}-e`)?.remove(); } } savebar(x); });
  $$('[data-set]', R).forEach(e => e.onchange = () => { const k = e.dataset.set; draft[k] = AIS_SCHEMA.properties[k].items.enum.filter(o => o === e.value ? e.checked : draft[k].includes(o)); savebar(x); });
  $$('[data-arr]', R).forEach(e => e.oninput = () => { draft[e.dataset.arr][e.dataset.i] = e.value; savebar(x); });
  $$('[data-del]', R).forEach(e => e.onclick = () => { draft[e.dataset.del].splice(e.dataset.i, 1); re(); });
  $$('[data-plus]', R).forEach(e => e.onclick = () => { const k = e.dataset.plus; draft[k].push(''); fields(x); $$(`[data-arr="${k}"]`).pop().focus(); });
  $$('[data-more]', R).forEach(e => e.onclick = () => { open.add(e.dataset.more); fields(x); });
  $$('[data-exp]', R).forEach(e => e.onclick = () => { const k = 'm' + e.dataset.exp; open.has(k) ? open.delete(k) : open.add(k); fields(x); $(`[data-exp="${e.dataset.exp}"]`).focus(); });
  $$('[data-n2k]', R).forEach(e => e.onchange = () => { draft[e.dataset.n2k].enabled = e.checked; savebar(x); });
  $$('[data-p]', R).forEach(e => e.oninput = () => { draft[e.dataset.p][e.dataset.f] = isNaN(e.value) || e.value === '' ? e.value : +e.value; savebar(x); });
  $$('[data-src]', R).forEach(e => e.oninput = () => { const s = draft[e.dataset.src].src; if (e.value) s[e.dataset.path] = e.value; else delete s[e.dataset.path]; savebar(x); });
}
function check(k) {
  const p = AIS_SCHEMA.properties[k], v = draft[k];
  if (p.type !== 'number' || p.enum) return '';
  if (typeof v !== 'number') return 'Enter a number.';
  if (p.minimum != null && v < p.minimum || p.maximum != null && v > p.maximum) return p.maximum == null ? `Enter ${p.minimum} or more.` : `Enter a number from ${p.minimum} to ${p.maximum}.`;
  return '';
}
function savebar(x) {
  const s = $('#save'), c = changes(x.n), bad = Object.keys(errors); if (!s) return;
  s.hidden = !c.length; $('#restart').hidden = !!c.length || !pending.length;
  s.innerHTML = `<div><p>${bad.length ? `<button class="link bad" id="jump">${bad.length} setting${bad.length > 1 ? 's need' : ' needs'} fixing</button>` : `${c.length} unsaved change${c.length > 1 ? 's' : ''}`}</p><button id="undo">Discard</button><button class="primary" id="dosave">Save</button></div>`;
  const jump = () => { const k = Object.keys(errors)[0]; find = ''; changedOnly = false; settings(x); const e = $('#f-' + k); e?.scrollIntoView({ block: 'center' }); e?.focus({ preventScroll: true }); };
  $('#jump')?.addEventListener('click', jump);
  $('#undo').onclick = () => { draft = null; settings(x); };
  $('#dosave').onclick = () => {
    errors = {}; if (!isN2k(x)) for (const k in draft) { const m = check(k); if (m) errors[k] = m; }
    if (Object.keys(errors).length) return jump();
    saved[x.n] = clone(draft);
    if (isN2k(x)) { const n = Object.values(draft).filter(d => d.enabled).length; boat[x.n].s = `Sending ${n} kind${n === 1 ? '' : 's'} of message`; if (boat[x.n].on) $('#onlabel').textContent = boat[x.n].s; }
    fields(x); toast(boat[x.n].on ? `Saved. ${x.t} restarted.` : 'Saved');
  };
}

/* Install and restart */
function install(n, btn) {
  btn.disabled = true; btn.textContent = 'Installing…';
  setTimeout(() => { boat[n] = { on: 0, fresh: 1, v: byName[n].v, s: 'Running' }; pending.push(n); bar(); tab = 'settings'; const here = location.hash === '#x-' + slug(n); if (here) render(); else if (location.hash === '#add') { const y = scrollY; list(); scrollTo(0, y); } toast(`${byName[n].t} installed`); }, 1400);
}
function bar() {
  const b = $('#restart'); b.hidden = !pending.length;
  b.innerHTML = `<div><p>${pending.length === 1 ? esc(byName[pending[0]].t) + ' is' : pending.length + ' extensions are'} ready. Restart to finish.</p><button class="primary" data-restart>Restart</button></div>`;
}
function restart() {
  ask('Restart Signal K?', '<p>Instruments, apps and alarms that use this server stop until it’s back.</p>', 'Restart', () => {
    const o = $('#overlay'), fresh = pending.filter(n => boat[n]?.fresh), first = fresh[fresh.length - 1];
    o.hidden = false; o.innerHTML = '<h2>Restarting Signal K</h2><div class="prog"><i></i></div><p class="soft">This page reconnects by itself.</p>';
    requestAnimationFrame(() => requestAnimationFrame(() => $('i', o).style.width = '70%'));
    setTimeout(() => { $('h2', o).textContent = 'Reconnecting'; $('i', o).style.width = '100%'; }, 1500);
    setTimeout(() => { pending.length = 0; o.hidden = true; bar(); tab = 'settings'; const to = fresh.length === 1 ? '#x-' + slug(first) : '#home'; if (location.hash === to) render(); else location.hash = to; toast('Signal K is back'); }, 2900);
  });
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-get],[data-app],[data-restart]'); if (!t) return;
  if (t.dataset.get) install(t.dataset.get, t); else if (t.dataset.app) toast(`${byName[t.dataset.app].t} would open here`); else restart();
});

/* Moving between pages */
let at = '', back = false;
function render() {
  const h = location.hash.slice(1), x = h.startsWith('x-') && bySlug[h.slice(2)];
  if (x) ext(x); else if (h === 'add') add(); else home();
  document.title = x ? x.t : h === 'add' ? 'Add an extension' : 'Extensions';
}
function go() {
  const left = at.startsWith('#x-') && bySlug[at.slice(3)];
  if (back) { back = false; return; }
  if (left && draft && changes(left.n).length) {
    const to = location.hash; back = true; location.hash = at;
    return ask('Leave without saving?', `<p>Your changes to ${esc(left.t)} will be lost.</p>`, 'Leave', () => { draft = null; location.hash = to; });
  }
  $('#toast').classList.remove('show'); at = location.hash; draft = null; errors = {}; find = ''; changedOnly = false; open = new Set(); if (left !== bySlug[at.slice(3)]) tab = 'settings';
  render(); bar(); scrollTo(0, 0); $('h1', main)?.focus({ preventScroll: true });
}
addEventListener('hashchange', go);
at = location.hash; render();
}
