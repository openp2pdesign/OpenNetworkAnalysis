// The view "Network": the numbers on the screen, what each choice asks for, every state, the drawing at 1440, 820 and
// 390px, and what is left after closing. PASS/FAIL per case, ends with ALL PASS.
// Usage: (platform) tests/run network.js [out.json]   One or two minutes. ONLY=numbers,widths runs only these parts.
// The app must run with ANALYSIS_URL=http://127.0.0.1:8099, as for the platform's networks.js (another address: the same
// ANALYSIS_URL here). There this script puts a door to the real analysis service, ANALYSIS_REAL_URL (default
// http://127.0.0.1:8000): it can close it, slow it down or answer with an error, so the app meets real problems.
// It makes the invented project of example.js for people of its own, and leaves them behind: a test database only.
// Screenshots: network-<width>-<what>.png, in SCREENSHOTS or the platform's folder of screenshots.
const http = require('http');
const path = require('path');
const T = require('omp/shell.js');
const { PEOPLE, fill } = require('./example.js');
const { wait, until, call } = T;
const door = new URL(process.env.ANALYSIS_URL || 'http://127.0.0.1:8099'), real = process.env.ANALYSIS_REAL_URL || 'http://127.0.0.1:8000';

// ---------------- the door to the service: how it answers, for each project
const modes = new Map();
const server = http.createServer(async (req, res) => {
  const parts = []; for await (const part of req) parts.push(part);
  const body = Buffer.concat(parts), mode = modes.get(JSON.parse(body).actions.project);
  if (mode === 'off') return req.socket.destroy();
  if (typeof mode === 'number') return res.writeHead(mode).end('{}');
  if (mode === 'slow') await wait(1500);
  try {
    const answer = await fetch(real + req.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    res.writeHead(answer.status, { 'Content-Type': 'application/json' }).end(Buffer.from(await answer.arrayBuffer()));
  } catch (error) { res.writeHead(502).end('{}'); }
});

// ---------------- in the page
// Before the page's code: writes down what is asked, and counts what a drawing could leave behind
const watch = () => {
  window.zq = { asked: [], contexts: [], listeners: 0, workers: 0 };
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...more) { const c = get.call(this, kind, ...more); if (c && /webgl/.test(kind) && !window.zq.contexts.includes(c)) window.zq.contexts.push(c); return c; };
  for (const target of [window, document]) {
    const add = target.addEventListener, remove = target.removeEventListener, live = [];
    const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2], capture = o => !!(o && typeof o === 'object' ? o.capture : o);
    target.addEventListener = function (type, fn, o) { const x = [type, fn, capture(o)]; if (!live.some(y => same(x, y))) { live.push(x); window.zq.listeners++; } return add.call(this, type, fn, o); };
    target.removeEventListener = function (type, fn, o) { const i = live.findIndex(y => same([type, fn, capture(o)], y)); if (i >= 0) { live.splice(i, 1); window.zq.listeners--; } return remove.call(this, type, fn, o); };
  }
  document.addEventListener('DOMContentLoaded', () => { const callAsync = Meteor.callAsync; Meteor.callAsync = function (name, ...args) { if (name === 'projectNetwork') window.zq.asked.push(args[1]); return callAsync.call(this, name, ...args); }; });
};
const inDrawing = (p, code, arg) => p.evaluate(([code, arg]) => {
  const element = document.querySelector('.ona-network'), d = Blaze.getView(element, 'Template.OnaNetwork').templateInstance().drawing;
  return new Function('d', 'arg', 'element', 'return ' + code)(d, arg, element);
}, [code, arg]);
const asked = p => p.evaluate(() => window.zq.asked.splice(0));
const state = p => p.$eval('.ona-card', e => e.dataset.onaState).catch(() => null);
// (after a moment: the page changes a little after the click)
const settled = async p => { await wait(80); await p.waitForFunction(() => !!document.querySelector('.ona-choices') && !document.querySelector('.ona-card'), null, { timeout: 45000 }); };
const number = (p, id) => p.$eval('[data-ona-number="' + id + '"]', e => e.textContent.trim()).catch(() => null);
const MEASURES = { discussions: ['degree', 'in_degree', 'out_degree', 'betweenness', 'eigenvector', 'pagerank', 'closeness'], changes: ['degree', 'betweenness', 'eigenvector', 'pagerank', 'closeness'] };
// How a number should be written, said here again
const written = (measure, v) => v === null ? '–' : /degree/.test(measure) ? String(v) : v < 1e-9 ? '0' : measure === 'pagerank' ? (v < 0.001 ? '<0.001' : v.toFixed(3)) : v < 0.01 ? '<0.01' : v.toFixed(2);

(async () => {
  await new Promise((done, failed) => server.once('error', failed).listen(Number(door.port), door.hostname, done));
  const b = await T.launch(), { check, end } = T.reporter(), pageErrors = [];
  const client = await T.mongodb().MongoClient.connect(T.mongoUrl), db = client.db();
  const t = Date.now().toString(36), { pid, names, ids } = await fill(db, { suffix: t });
  const idOf = name => ids[PEOPLE.indexOf(name)];
  const shot = (p, name) => p.screenshot({ path: path.join(process.env.SCREENSHOTS || T.screenshotsDir, 'network-' + name + '.png') });
  const page = (who, { width = 1440, height = 900, before } = {}) => T.login(b, who + t, async browser => {
    const touch = width < 1000, context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
    const p = await context.newPage(); await p.addInitScript(watch); if (before) await before(p);
    p.on('pageerror', e => pageErrors.push(String(e).slice(0, 200))); p.on('console', m => { if (/^(Exception|TypeError|Error)/.test(m.text())) pageErrors.push(m.text().slice(0, 200)); });
    return p;
  });
  const open = async (p, project = pid) => { await p.goto(T.base + '/projects/' + project, T.DOM_READY); await p.waitForSelector('.ona-network'); };
  const show = async (p, selector) => { await p.click(selector); await settled(p); };
  const choices = async p => { if (!await p.isVisible('[data-ona-communities]')) await p.click('.ona-choices > summary'); };
  const choose = async (p, name) => {
    const q = await inDrawing(p, `(() => { const q = d.pixelOfPerson(arg), r = element.querySelector('.ona-drawing').getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; })()`, idOf(name));
    // Two clicks in 0.3 seconds are a double click
    await wait(320); await p.mouse.click(q.x, q.y);
  };

  // The numbers are the method's; each choice asks only for what it needs
  const numbers = async () => {
    const p = await page('anna'); await open(p); await settled(p);
    check('the address is network, the title has %%%', await p.$eval('[data-view=ona-network]', e => e.getAttribute('href')) === '?view=network' && /^Network · .* · %%%OpenNetworkAnalysis$/.test(await p.title()), await p.title());
    const first = await asked(p);
    check('at the start: one question, both networks with the edges, only the degree', JSON.stringify(first) === JSON.stringify([{ networks: ['discussions', 'changes'], measures: ['degree'], edges: true }]), first);
    check('All edges: everybody with edges has the same size, a sentence says why', await inDrawing(p, 'new Set(arg.map(id => d.radiusOf(id).toFixed(3))).size', PEOPLE.slice(0, 22).map(idOf)) === 1 && /not measured together/.test(await p.textContent('[data-ona-sentence]')) && !await p.$('[data-ona-measure]'));
    const own = await call(p, 'projectNetwork', pid, {}); await asked(p);
    const people = ['anna', 'mira', 'vera'], wrong = [], questions = [], texts = JSON.parse(require('fs').readFileSync(path.join(__dirname, '../../i18n/en.i18n.json')));
    for (const network of ['discussions', 'changes']) {
      await show(p, `[data-ona-network=${network}]`);
      const values = own.measures[network].periods[0].people;
      check(network + ': the measures it has', JSON.stringify(await p.$$eval('[data-ona-measure]', e => e.map(x => x.dataset.onaMeasure))) === JSON.stringify(MEASURES[network]));
      for (const measure of MEASURES[network]) {
        await choices(p); await show(p, `[data-ona-measure=${measure}]`);
        questions.push([network, measure, await asked(p)]);
        if ((await p.textContent('[data-ona-sentence]')) !== texts['ona_' + measure + '_' + network]) wrong.push([network, measure, 'sentence']);
        // The sizes in the drawing are in the order of the numbers of the method
        const sizes = await inDrawing(p, 'arg.map(id => d.radiusOf(id))', ids), linked = ids.map((id, i) => [values[id] && values[id][measure], sizes[i]]).filter(([v], i) => own.edges.some(e => e.network === network && [e.source, e.target].includes(ids[i])));
        linked.sort((a, b) => a[0] - b[0]).forEach(([v, size], i, all) => { if (i && (size < all[i - 1][1] - 0.001 || (v > all[i - 1][0] + 1e-6 && size <= all[i - 1][1]))) wrong.push([network, measure, 'size', v, size]); });
        for (const who of people) {
          await choose(p, who); const got = (await until(async () => (await p.$eval('.ona-name', e => e.textContent).catch(() => '')) === who + t && number(p, measure), 3000, 30)).v;
          if (got !== written(measure, values[idOf(who)][measure])) wrong.push([network, measure, who, got, values[idOf(who)][measure]]);
        }
        await p.click('[data-ona-close]');
      }
      await choices(p); await show(p, '[data-ona-measure=degree]');
    }
    check('the numbers, the sizes and the sentences of 12 measures are the method’s and SENTENCES.md’s', !wrong.length, wrong);
    check('each choice asks only for its own network and measure, without the edges; the degree was already there', questions.every(([network, measure, q]) => measure === 'degree' ? !q.length : JSON.stringify(q) === JSON.stringify([{ networks: [network], measures: [measure], edges: false }])), questions.filter(([, m, q]) => q.length !== (m === 'degree' ? 0 : 1)));
    await show(p, '[data-ona-network=discussions]'); await choices(p); const title = () => p.$eval('.ona-legend p', e => e.textContent.trim()).catch(() => null), titles = [await title()];
    await p.click('[data-ona-communities]'); await settled(p); titles.push(await title());
    await choose(p, 'anna'); await p.waitForSelector('[data-ona-number=community]');
    const q = await asked(p);
    check('communities: only them are asked, with the resolution; the number is the method’s', JSON.stringify(q) === JSON.stringify([{ networks: ['discussions'], measures: ['community'], edges: false, resolution: 1 }]) && await number(p, 'community') === String(own.measures.discussions.periods[0].people[idOf('anna')].community), q);
    await choices(p); await p.$eval('[data-ona-resolution]', e => { e.value = '1.5'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }); await settled(p);
    const again = await asked(p);
    check('another resolution: asked once, at the end', again.length === 1 && again[0].resolution === 1.5 && (await p.textContent('.ona-range output')) === '1.5', again);
    // With communities the colour is theirs: the measure is only the size
    await choices(p); await show(p, '[data-ona-measure=betweenness]'); titles.push(await title());
    await choices(p); await show(p, '[data-ona-communities]'); titles.push(await title());
    check('the title of the legend: Size with communities, Size and colour without', JSON.stringify(titles) === JSON.stringify(['Size and colour: Degree', 'Size: Degree', 'Size: Betweenness', 'Size and colour: Betweenness']), titles);
    // Counted here from the edges of the method
    await show(p, '[data-ona-network=all]'); await p.click('[data-ona-close]').catch(() => {}); await choose(p, 'ben'); await p.waitForSelector('.ona-numbers');
    const id = idOf('ben'), count = f => String(own.edges.filter(f).length);
    check('a person: received, given and changes are the edges', await number(p, 'received') === count(e => e.network === 'discussions' && e.target === id) && await number(p, 'given') === count(e => e.network === 'discussions' && e.source === id) && await number(p, 'changes') === count(e => e.network === 'changes' && [e.source, e.target].includes(id)));
    const lineId = await p.$eval('.ona-chosen [data-ona-line]', e => e.dataset.onaLine), [network, a, z] = JSON.parse(lineId);
    // A line of the drawing whose middle is far from every person
    const on = await inDrawing(p, `(() => { const r = element.querySelector('.ona-drawing').getBoundingClientRect(), free = arg.lines.map(id => d.pixelOfLine(id, 0.5)).find(q => arg.people.every(id => { const o = d.pixelOfPerson(id); return Math.hypot(o.x - q.x, o.y - q.y) > d.radiusOf(id) + 14; })); return { x: r.left + free.x, y: r.top + free.y }; })()`,
      { people: ids, lines: await p.$$eval('.ona-chosen [data-ona-line]', e => e.map(x => x.dataset.onaLine)) });
    await p.click('.ona-chosen [data-ona-line]'); await p.waitForSelector('.ona-dates');
    const dates = own.edges.filter(e => e.network === network && [a, z].includes(e.source) && [a, z].includes(e.target)).map(e => e.date).sort().reverse();
    check('a line: every edge with its date', JSON.stringify(await p.$$eval('.ona-dates time', e => e.map(x => x.getAttribute('datetime')))) === JSON.stringify(dates), dates.length);
    await p.click('[data-ona-close]'); await wait(320); await p.mouse.click(on.x, on.y); await wait(300);
    check('a click on a line of the drawing chooses a line', !!await p.$('.ona-dates'), await p.evaluate(q => ({ ...q, under: document.elementFromPoint(q.x, q.y).className, chosen: document.querySelector('.ona-chosen').textContent.replace(/\s+/g, ' ').slice(0, 60) }), on));
    await p.context().close();
  };

  // What the app says when something is missing or goes wrong
  const states = async () => {
    // A project of its own: the service answers differently for it, not for the other parts
    const { pid } = await fill(db, { suffix: 'y' + t }), p = await page('beny'), empty = await call(p, 'createProject');
    await open(p, empty); await p.waitForSelector('[data-ona-state=empty]', { timeout: 20000 });
    check('a new project: no edges yet', !!await p.isDisabled('[data-ona-network=changes]')); await shot(p, '1440-empty');
    modes.set(pid, 'slow'); await open(p, pid); await settled(p); await show(p, '[data-ona-network=changes]');
    await p.click('[data-ona-communities]'); await p.waitForSelector('[data-ona-state=calculating]', { timeout: 1200 }).then(() => check('calculating', true), () => check('calculating', false, 'the state was not seen'));
    await settled(p);
    // Each problem, with a resolution that was never asked before
    const say = [], resolutions = [0.6, 0.7, 0.8, 0.9, 1.2, 1.3];
    const more = async () => { await p.$eval('[data-ona-resolution]', (e, v) => { e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, String(resolutions.shift())); };
    for (const [mode, want, button] of [['off', 'not-there', true], [503, 'too-long', true], [413, 'too-large', false]]) {
      modes.set(pid, mode); await more(); await p.waitForSelector(`[data-ona-state=${want}]`, { timeout: 8000 }).catch(() => {});
      const card = await p.$eval('.ona-card', e => ({ text: e.textContent.replace(/\s+/g, ' ').trim(), again: !!e.querySelector('[data-ona-again]') })).catch(() => ({ text: '' })); say.push(card.text);
      check('the service: ' + want + ', in its own words, the drawing stays', await state(p) === want && card.again === button && (await inDrawing(p, 'd.names().length')) > 15, card);
      if (want === 'not-there') await shot(p, '1440-not-there');
    }
    check('the words are all different', new Set(say).size === say.length);
    modes.set(pid, 'off'); await more(); await p.waitForSelector('[data-ona-state=not-there]'); modes.delete(pid); await p.click('[data-ona-again]'); await settled(p);
    check('Try again, with the service back', !!await number(p, 'community') || !await state(p));
    // More than 30 questions in a minute
    await p.evaluate(async pid => { await Promise.all(Array.from({ length: 31 }, () => Meteor.callAsync('projectNetwork', pid, { measures: ['degree'], edges: false }).catch(() => {}))); }, pid);
    await more(); await p.waitForSelector('[data-ona-state=too-many-requests]', { timeout: 8000 }).catch(() => {});
    check('too many requests', await state(p) === 'too-many-requests', await state(p));
    await p.context().close();
  };
  // An older result; a project that changed while the view was open
  const changes = async () => {
    const other = await fill(db, { suffix: 'z' + t }), p = await page('annaz'); await open(p, other.pid); await settled(p);
    const line = JSON.stringify(['discussions', ...[other.ids[0], other.ids[20]].sort()]), has = () => inDrawing(p, '(() => { try { return !!d.pixelOfLine(arg); } catch (e) { return false; } })()', line);
    const before = await has();
    await call(p, 'SimpleChat.newMessage', '@' + other.names[20] + ' welcome', other.pid + '-project', other.names[0], null, null, null); await asked(p);
    await show(p, '[data-ona-network=discussions]'); await p.click('[data-ona-measure=pagerank]'); await until(has, 8000); await settled(p);
    const q = await asked(p);
    check('the project changed: the edges are asked again, once, and the new one is there', !before && await has() && q.length === 2 && q[1].edges === true && q[1].measures.includes('pagerank'), q);
    modes.set(other.pid, 'off'); await call(p, 'SimpleChat.newMessage', 'one more', other.pid + '-project', other.names[0], null, null, null);
    await open(p, other.pid); await p.waitForSelector('.ona-old', { timeout: 15000 }).catch(() => {});
    check('the service is off: the older result, with its date', /An older result, of \d+ \w+ \d{4}/.test(await p.textContent('.ona-old').catch(() => '')) && !!await p.$('.ona-choices')); await shot(p, '1440-old');
    await p.context().close();
  };
  const cannot = async () => {
    const noGL = await page('carla', { before: p => p.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return /webgl/.test(kind) ? null : get.call(this, kind, ...more); }; }) });
    await open(noGL); await noGL.waitForSelector('[data-ona-state=webgl]', { timeout: 15000 }).catch(() => {});
    check('a browser without WebGL: says so, the page works', await state(noGL) === 'webgl' && !!await noGL.$('[data-view=view-overview]')); await noGL.context().close();
    let blocked = true; const p = await page('dario', { before: p => p.route('**/__meteor__/dynamic-import/**', route => blocked ? route.abort() : route.continue()) });
    await open(p); await p.waitForSelector('[data-ona-state=cannot-load]', { timeout: 15000 }).catch(() => {});
    check('the drawing cannot be loaded: says so', await state(p) === 'cannot-load', await state(p));
    blocked = false; await p.click('[data-ona-again]').catch(() => {}); await settled(p).then(() => check('Try again loads it', true), () => check('Try again loads it', false, 'still not there')); await p.context().close();
  };

  // The three widths: the same places, the names, no page wider than the screen
  // (a project of its own: with eight people there at once, the platform's header is wider than a phone)
  const widths = async () => {
    const places = {}, u = 'w' + t, { pid, ids } = await fill(db, { suffix: u }), idOf = name => ids[PEOPLE.indexOf(name)];
    for (const [width, height, who, least] of [[1440, 900, 'elif', 23], [820, 1180, 'farid', 22], [390, 844, 'greta', 15]]) {
      const p = await page(who + 'w', { width, height }); await open(p, pid); await settled(p); await wait(500); await shot(p, width + '-all');
      const read = () => inDrawing(p, 'arg.map(id => { const q = d.pointAt(d.pixelOfPerson(id)); return [Math.round(q.x), Math.round(q.y)]; })', ids);
      const start = JSON.stringify(await read()), written = await inDrawing(p, 'd.names().length'); places[width] = start;
      check(width + ': names written: ' + written + ' of 25', written >= least);
      await show(p, '[data-ona-network=discussions]'); await wait(300); await shot(p, width + '-discussions'); await p.click('[data-ona-measure=betweenness]'); await settled(p); await p.click('[data-ona-communities]'); await settled(p); await wait(300); await shot(p, width + '-communities');
      check(width + ': people don’t move when a choice changes', JSON.stringify(await read()) === start);
      check(width + ': the page is not wider than the screen', await p.evaluate(width => document.documentElement.scrollWidth <= width && document.querySelector('.omp-shell-main').scrollWidth <= document.querySelector('.omp-shell-main').clientWidth + 1, width));
      check(width + ': no name under a panel or a button', await inDrawing(p, `(() => { const r = element.querySelector('.ona-drawing').getBoundingClientRect(), over = [...element.querySelectorAll('.ona-panel, .ona-zoom')].map(e => e.getBoundingClientRect()), pen = document.createElement('canvas').getContext('2d'); pen.font = '500 12px ' + getComputedStyle(element.querySelector('.ona-drawing')).fontFamily; return d.names().every(n => { const w = pen.measureText(n.text).width / 2 - 1, x = r.left + n.x, y = r.top + n.y; return !over.some(b => x - w < b.right && x + w > b.left && y - 5 < b.bottom && y + 5 > b.top); }); })()`));
      await p.$eval('.ona-view', e => e.scrollIntoView({ block: 'center' })); await wait(200);
      const q = await inDrawing(p, `(() => { const q = d.pixelOfPerson(arg), r = element.querySelector('.ona-drawing').getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; })()`, idOf('mira'));
      if (width < 1000) await p.touchscreen.tap(q.x, q.y); else await p.mouse.click(q.x, q.y);
      await wait(700); await shot(p, width + '-person'); check(width + ': choosing a person', (await p.textContent('.ona-name').catch(() => '')) === 'mira' + u);
      await show(p, '[data-ona-network=changes]'); await wait(300); await shot(p, width + '-changes'); await p.context().close();
    }
    check('the same places at every width and for everybody', new Set(Object.values(places)).size === 1);
  };
  const hands = async () => {
    const p = await page('hugo'); await open(p); await settled(p); await wait(300);
    const box = await p.$eval('.ona-drawing', e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width * 0.7, y: r.top + r.height / 2 }; }), size = () => inDrawing(p, 'd.radiusOf(arg)', idOf('anna')), before = await size();
    await p.mouse.move(box.x, box.y); await p.mouse.wheel(0, -200); await wait(400);
    check('the wheel alone doesn’t zoom; a sentence says how', await size() === before && /wheel to zoom/.test(await p.textContent('.ona-drawing')));
    await p.keyboard.down('Control'); await p.mouse.wheel(0, -200); await p.keyboard.up('Control'); await wait(600); const zoomed = await size();
    await p.click('[data-ona-zoom=fit]'); await wait(500); const fitted = await size(); await p.click('[data-ona-zoom=in]'); await wait(500);
    check('Ctrl and the wheel zoom; Fit; the buttons', zoomed > before && Math.abs(fitted - before) < 0.01 && await size() > before, { before, zoomed, fitted });
    await p.focus('[data-ona-network=discussions]'); await p.keyboard.press('Enter'); await settled(p); await p.focus('[data-ona-measure=closeness]'); await p.keyboard.press('Space'); await settled(p);
    const visible = await p.$eval('[data-ona-measure=closeness]', e => getComputedStyle(e).outlineStyle !== 'none');
    await p.focus('[data-ona-communities]'); await p.keyboard.press('Space'); await settled(p); await p.focus('[data-ona-resolution]'); await p.keyboard.press('ArrowRight'); await settled(p);
    check('the choices with the keyboard, with the focus in sight', visible && await p.getAttribute('[data-ona-measure=closeness]', 'aria-pressed') === 'true' && await p.isChecked('[data-ona-communities]') && (await p.textContent('.ona-range output')) === '1.1', { visible, pressed: await p.getAttribute('[data-ona-measure=closeness]', 'aria-pressed'), output: await p.textContent('.ona-range output').catch(() => null) });
    await p.context().close();
  };
  const leaves = async () => {
    const p = await page('ines'); await open(p); await settled(p);
    const round = async whole => { await p.click('[data-view=view-overview]'); await p.waitForSelector('.ona-network', { state: 'detached' }); const left = await p.evaluate(() => ({ canvases: document.querySelectorAll('canvas').length, contexts: window.zq.contexts.filter(c => !c.isContextLost()).length, listeners: window.zq.listeners })); await p.click('[data-view=ona-network]'); await p.waitForSelector('.ona-network'); if (whole) await settled(p); return left; };
    const first = await round(true); let last; for (let i = 0; i < 10; i++) last = await round(i % 3 !== 2);
    last = await round(true); await settled(p);
    check('opened and closed ten times, also while it was loading: nothing is left', last.contexts === 0 && last.listeners <= first.listeners && last.canvases === first.canvases, { first, last });
    await p.context().close();
  };

  // Two networks in one page: other people, other colours, other choices
  const twice = async () => {
    const other = await fill(db, { suffix: 'v' + t }), some = other.ids.slice(0, 13), p = await page('annav');
    await open(p, other.pid); await settled(p); await asked(p);
    // The first is the view. The second, under it: about half of the people, renamed, and only their edges
    await p.evaluate(([project, ids]) => {
      const first = document.querySelector('.ona-network'), look = JSON.parse(JSON.stringify(Blaze.getView(first, 'Template.OnaNetwork').templateInstance().look));
      look.background = '#eef6ee'; look.lines.discussions.normal = '#d08080'; look.gradient = ['#ffffff', '#ffdddd', '#ffaaaa', '#dd5555', '#990000'];
      const inside = new Set(ids), only = object => Object.fromEntries(Object.entries(object).filter(([id]) => inside.has(id)));
      window.zq.second = [];
      const source = { ask: async options => {
        window.zq.second.push(options); const asking = Meteor.callAsync('projectNetwork', project, options); window.zq.asked.pop(); const answer = await asking;
        for (const { periods } of Object.values(answer.measures)) for (const period of periods) period.people = only(period.people);
        answer.people = answer.people.filter(({ id }) => inside.has(id)).map(({ id }, i) => ({ id, username: 'other ' + i })); answer.nodes = answer.nodes.filter(({ id }) => inside.has(id));
        if (answer.edges) answer.edges = answer.edges.filter(e => inside.has(e.source) && inside.has(e.target));
        return answer;
      } };
      const place = document.createElement('div'); place.id = 'second'; place.style.height = '700px'; document.querySelector('.omp-shell-main').append(place);
      window.zq.view = Blaze.renderWithData(Template.OnaNetwork, { source, look }, place);
    }, [other.pid, some]);
    const both = () => p.evaluate(() => [...document.querySelectorAll('.ona-network')].map(n => {
      const { drawing: d, people } = Blaze.getView(n, 'Template.OnaNetwork').templateInstance(), all = people.get() ? people.get().people : [], text = s => (n.querySelector(s) || { textContent: null }).textContent;
      return { phase: n.dataset.phase, network: n.dataset.network, measure: (n.querySelector('[data-ona-measure][aria-pressed=true]') || { dataset: {} }).dataset.onaMeasure || null, communities: !!(n.querySelector('[data-ona-communities]') || {}).checked,
        resolution: text('.ona-range output'), chosen: text('.ona-name'), people: all.length, background: n.querySelector('.ona-drawing').style.backgroundColor, names: d && d.names().map(x => x.text).sort().join(),
        places: d && JSON.stringify(all.map(({ id }) => { const q = d.pointAt(d.pixelOfPerson(id)); return [Math.round(q.x), Math.round(q.y)]; })), zoom: d && all.length ? d.radiusOf(all[0].id) : null };
    }));
    const quiet = async () => { await wait(100); await p.waitForFunction(() => document.querySelectorAll('.ona-choices').length === 2 && !document.querySelector('.ona-card'), null, { timeout: 30000 }); };
    const press = async selector => { await p.$eval('#second ' + selector, e => e.click()); await quiet(); };
    await quiet(); await wait(500); const [a0, b0] = await both();
    check('two networks: each has its people and its colours', a0.people === 25 && b0.people === 13 && /other/.test(b0.names) && !/other/.test(a0.names) && a0.background !== b0.background, { first: [a0.people, a0.background], second: [b0.people, b0.background] });
    await press('[data-ona-network=discussions]'); await press('[data-ona-measure=pagerank]'); await press('[data-ona-communities]');
    await p.$eval('#second [data-ona-resolution]', e => { e.value = 1.4; for (const type of ['input', 'change']) e.dispatchEvent(new Event(type, { bubbles: true })); }); await quiet();
    await press('[data-ona-zoom=in]'); await wait(500);
    const { name, ...q } = await p.evaluate(id => { const n = document.querySelector('#second .ona-network'), { drawing: d, people } = Blaze.getView(n, 'Template.OnaNetwork').templateInstance(); n.scrollIntoView({ block: 'center' }); const r = n.querySelector('.ona-drawing').getBoundingClientRect(), c = d.pixelOfPerson(id); return { name: people.get().names.get(id), x: r.left + c.x, y: r.top + c.y }; }, some[0]);
    await p.mouse.click(q.x, q.y); await wait(700); await shot(p, '1440-two'); const [a1, b1] = await both();
    check('two networks: the choices of the second change only the second', JSON.stringify(a1) === JSON.stringify(a0) && b1.network === 'discussions' && b1.measure === 'pagerank' && b1.communities && b1.resolution === '1.4' && b1.zoom !== b0.zoom && b1.chosen === name, { before: a0, after: a1, second: b1 });
    check('two networks: each asks only its own source', (await asked(p)).length === 0 && await p.evaluate(() => window.zq.second.length) >= 3);
    await p.$eval('.ona-network [data-ona-network=changes]', e => e.click()); await quiet(); await wait(300); const [a2, b2] = await both();
    check('two networks: a choice of the first changes only the first', a2.network === 'changes' && a2.places === a0.places && JSON.stringify(b2) === JSON.stringify(b1), { before: b1, after: b2 });
    await p.evaluate(() => { Blaze.remove(window.zq.view); document.getElementById('second').remove(); }); await show(p, '[data-ona-network=discussions]'); await p.click('[data-ona-zoom=in]'); await wait(500); const [a3] = await both();
    check('two networks: one closes, the other goes on', a3.network === 'discussions' && a3.zoom !== a2.zoom && a3.places === a0.places && await p.evaluate(() => window.zq.contexts.filter(c => !c.isContextLost()).length > 0), a3);
    await p.context().close();
  };

  const parts = { twice, numbers, states, changes, cannot, widths, hands, leaves }, only = process.env.ONLY ? process.env.ONLY.split(',') : Object.keys(parts);
  const run = name => parts[name]().catch(e => check(name + ': the part ended', false, String(e && e.stack).slice(0, 600)));
  // Two at a time: each has its own person, and the drawings need the processor
  const rows = [['numbers', 'cannot', 'leaves'], ['states', 'changes', 'hands', 'widths', 'twice']];
  await Promise.all(rows.map(async row => { for (const name of row) if (only.includes(name)) await run(name); }));
  check('no errors in the pages', !pageErrors.length, pageErrors.slice(0, 5));
  await b.close(); await client.close(); server.close(); server.closeAllConnections();
  process.exitCode = end(process.argv[2]);
})().catch(e => { console.error(e); process.exit(1); });
