// A network with its choices, for any source of data and any look:
//
//   {{> OnaNetwork source=source look=look}}
//
// source.ask(options) returns a promise of an answer as the one of projectNetwork
// (docs/platform/NETWORKS.md): people, edges, measures, actionsSign,
// calculatedAt, old, made_with, cite. The options are the same too: networks,
// measures, resolution, edges. It fails with the same errors.
// look: ui/network_look.js.
//
// Everything is kept in the template's instance: two networks in one page have
// different data and choices. The numbers all come from the source: nothing is
// calculated here but the places (place.js), the sums of the edges of two
// people, sizes and colours.
import { Blaze } from 'meteor/blaze';
import { Template } from 'meteor/templating';
import { Tracker } from 'meteor/tracker';
import { ReactiveVar } from 'meteor/reactive-var';
import { i18n } from '/imports/platform/api.js';
import { linesOf, isIn, periodOf, aboutPerson, otherOf, writeNumber, isWhole } from './data.js';
import { peopleLook, legendValues, legendWeights, sizeOf, shareOf, gradientColour, widthOf, communityColour } from './appearance.js';

const t = (key, values) => i18n.__(key, values);
const NETWORKS = [{ id: 'all', label: 'ona_all_edges' }, { id: 'discussions', label: 'ona_discussions' }, { id: 'changes', label: 'ona_changes' }];
const BOTH = ['discussions', 'changes'];
// directed: only the network with a direction has it
const MEASURES = [
    { id: 'degree', label: 'ona_degree' },
    { id: 'in_degree', label: 'ona_in_degree', directed: true },
    { id: 'out_degree', label: 'ona_out_degree', directed: true },
    { id: 'betweenness', label: 'ona_betweenness' },
    { id: 'eigenvector', label: 'ona_eigenvector' },
    { id: 'pagerank', label: 'ona_pagerank' },
    { id: 'closeness', label: 'ona_closeness' }
];
const measuresOf = network => MEASURES.filter(measure => network === 'discussions' || !measure.directed);

// The words of each thing that can go wrong. again: whether to try again can
// be of use
const PROBLEMS = {
    'webgl': { again: false },
    'cannot-load': { again: true },
    'not-there': { again: true },
    'too-long': { again: true },
    'too-large': { again: false },
    'too-many-requests': { again: true },
    'not-authorized': { again: false },
    'not-found': { again: false },
    'invalid-options': { again: false },
    'unknown': { again: true }
};
const problemOf = function(error) {
    const name = error.error === 'no-network' ? (error.details || {}).why : error.error;
    if (Object.prototype.hasOwnProperty.call(PROBLEMS, name)) return name;
    // A mistake of this code, or of a library: for who looks for it
    console.error(error);
    return 'unknown';
};
const problem = name => Object.assign(new Error(name), { error: name });

const day = date => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const dayAndTime = date => day(date) + ', ' + new Date(date).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const periodText = period => (day(period.from) === day(period.to) ? t('ona_one_day', { day: day(period.from) }) : t('ona_period', { from: day(period.from), to: day(period.to) }));
const times = count => (count === 1 ? t('ona_once') : count === 2 ? t('ona_twice') : t('ona_times', { count }));

const hasWebGL = function() {
    const context = document.createElement('canvas').getContext('webgl2');
    if (!context) return false;
    // Browsers give a few of them only
    const lose = context.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return true;
};

Template.OnaNetwork.onCreated(function() {
    const instance = this;
    const { source, look } = Template.currentData();
    instance.look = look;
    // 'loading', 'ready', 'empty', 'problem' (there is no drawing)
    instance.phase = new ReactiveVar('loading');
    // While the drawing is there: null, 'calculating' or the name of a problem
    instance.waiting = new ReactiveVar(null);
    instance.problem = new ReactiveVar(null);
    instance.network = new ReactiveVar('all');
    instance.measure = new ReactiveVar('degree');
    instance.communities = new ReactiveVar(false);
    instance.resolution = new ReactiveVar(1);
    // The number beside the slider, also while it moves
    instance.resolutionShown = new ReactiveVar(1);
    instance.chosen = new ReactiveVar(null);
    instance.choicesOpen = new ReactiveVar(true);
    // { people, names, lines, sign }: the network, without its numbers
    instance.people = new ReactiveVar(null);
    // What is on the screen: { values, highest, communities, parts, answer }
    instance.numbers = new ReactiveVar(null);
    instance.stopping = new AbortController();
    instance.drawing = null;
    // The numbers that arrived: 'discussions degree' -> { people, highest, parts, answer }
    let kept = new Map();
    let turn = 0;

    const signOf = answer => JSON.stringify([answer.actionsSign, Object.entries(answer.made_with || {}).sort()]);
    const keyOf = (network, measure, resolution) => [network, measure].concat(measure === 'community' ? [resolution] : []).join(' ');
    const keep = function(answer, resolution) {
        Object.entries(answer.measures).forEach(function([network, { periods, highest }]) {
            const { people, parts } = periods[0];
            const names = new Set(Object.values(people).flatMap(values => Object.keys(values)));
            names.forEach(measure => kept.set(keyOf(network, measure, resolution), {
                values: Object.fromEntries(Object.entries(people).map(([id, values]) => [id, values[measure]])),
                highest: highest[measure] || 0, parts, answer
            }));
        });
    };
    const choices = () => ({ network: instance.network.get(), measure: instance.measure.get(), communities: instance.communities.get(), resolution: instance.resolution.get() });
    // What the choices need: nothing with All edges, because the two networks
    // are never measured together
    const needed = ({ network, measure, communities }) => (network === 'all' ? [] : [measure].concat(communities ? ['community'] : []));

    // Takes the network of an answer: the lines, the places, a new drawing
    const takeNetwork = async function(answer) {
        const lines = linesOf(answer.edges);
        const names = new Map(answer.people.map(({ id, username }) => [id, username || t('ona_deleted')]));
        const people = answer.nodes.map(({ id }) => ({ id, name: names.get(id) || t('ona_deleted') }));
        const data = { people, names, lines, sign: signOf(answer) };
        const { placePeople, createDrawing } = instance.library;
        const placed = lines.length ? await placePeople({ people: people.map(({ id }) => id), lines }, { largest: look.sizes.largest, signal: instance.stopping.signal }) : null;
        if (instance.stopping.signal.aborted) return;
        if (instance.drawing) instance.drawing.stop();
        instance.drawing = null;
        const chosen = instance.chosen.get();
        if (chosen && !(chosen.person ? names.has(chosen.person) : lines.some(({ id }) => id === chosen.line))) instance.chosen.set(null);
        instance.people.set(data);
        if (placed) {
            const element = instance.find('.ona-drawing');
            instance.drawing = createDrawing(element, {
                people, lines, placed, look, font: getComputedStyle(element).fontFamily,
                words: { wheel: t('ona_zoom_wheel'), appleWheel: t('ona_zoom_wheel_apple'), touch: t('ona_zoom_touch') },
                onChoose: instance.choose,
                covers: instance.covers
            });
        }
        instance.phase.set(placed ? 'ready' : 'empty');
    };

    // Everything from the start: also for "Try again" when there is no drawing
    instance.start = async function() {
        const mine = ++turn;
        instance.phase.set('loading');
        instance.problem.set(null);
        try {
            if (!hasWebGL()) throw problem('webgl');
            const library = Promise.all([import('./place.js'), import('./drawing.js')]).then(([place, drawing]) => {
                instance.library = { placePeople: place.placePeople, createDrawing: drawing.createDrawing };
            }, () => { throw problem('cannot-load'); });
            const [answer] = await Promise.all([source.ask({ networks: BOTH, measures: ['degree'], edges: true }), library]);
            if (instance.stopping.signal.aborted || mine !== turn) return;
            kept = new Map();
            keep(answer, 1);
            instance.numbers.set({ answer });
            await takeNetwork(answer);
        } catch (error) {
            if (instance.stopping.signal.aborted || mine !== turn) return;
            instance.problem.set(problemOf(error));
            instance.phase.set('problem');
        }
    };

    // Asks for what the choices need and is not here yet, and shows it
    instance.update = async function() {
        const mine = ++turn;
        const now = choices();
        const { network, measure, communities, resolution } = now;
        const missing = needed(now).filter(each => !kept.has(keyOf(network, each, resolution)));
        instance.waiting.set(null);
        try {
            if (missing.length) {
                instance.waiting.set('calculating');
                const more = missing.includes('community') ? { resolution } : {};
                let answer = await source.ask(Object.assign({ networks: [network], measures: missing, edges: false }, more));
                if (instance.stopping.signal.aborted || mine !== turn) return;
                if (signOf(answer) !== instance.people.get().sign) {
                    // The project has changed: the edges again, with all the
                    // numbers in the same answer, so that they agree
                    const measures = Array.from(new Set(['degree'].concat(needed(now))));
                    answer = await source.ask(Object.assign({ networks: BOTH, measures, edges: true }, communities ? { resolution } : {}));
                    if (instance.stopping.signal.aborted || mine !== turn) return;
                    kept = new Map();
                    keep(answer, resolution);
                    await takeNetwork(answer);
                    if (instance.stopping.signal.aborted || mine !== turn) return;
                } else {
                    keep(answer, resolution);
                }
                instance.waiting.set(null);
            }
            const found = network === 'all' ? null : kept.get(keyOf(network, measure, resolution));
            const groups = network !== 'all' && communities ? kept.get(keyOf(network, 'community', resolution)) : null;
            const answers = [found, groups].filter(Boolean).map(({ answer }) => answer);
            instance.numbers.set({
                network, measure,
                values: found && found.values, highest: found && found.highest, parts: found && found.parts,
                communities: groups && groups.values,
                answer: answers.find(({ old }) => old) || answers[0] || kept.get('discussions degree').answer
            });
        } catch (error) {
            if (instance.stopping.signal.aborted || mine !== turn) return;
            // The drawing stays, without numbers
            instance.numbers.set({ network, measure, answer: kept.get('discussions degree').answer });
            instance.waiting.set(problemOf(error));
        }
    };

    // The panels and the buttons over the drawing, in its pixels
    instance.covers = function() {
        if (instance.view.isDestroyed) return [];
        const { left, top, right, bottom } = instance.find('.ona-drawing').getBoundingClientRect();
        return instance.findAll('.ona-panel, .ona-zoom').map(each => each.getBoundingClientRect())
            .filter(box => box.width && box.left < right && box.right > left && box.top < bottom && box.bottom > top)
            .map(box => ({ left: box.left - left, top: box.top - top, right: box.right - left, bottom: box.bottom - top }));
    };
    // Whether the panels are over the drawing: network.css decides
    instance.isWide = () => !!getComputedStyle(instance.find('.ona-network')).getPropertyValue('--ona-wide').trim();
    instance.choose = function(chosen) {
        instance.chosen.set(chosen);
        if (!chosen) return;
        // On a computer who is chosen is over the drawing, under the choices:
        // they make room. On a phone it is below the drawing:
        // its name and first numbers come in sight, and the drawing stays there
        if (instance.isWide()) instance.choicesOpen.set(false);
        else Tracker.afterFlush(() => { if (!instance.view.isDestroyed && instance.find('.ona-chosen .ona-name')) instance.find('.ona-chosen .ona-name').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
    };
    // How everybody looks now: the same for the drawing and for the legend
    instance.looks = function() {
        const { people, lines } = instance.people.get();
        const network = instance.network.get();
        const numbers = instance.numbers.get();
        const linked = new Set(lines.filter(line => isIn(line, network)).flatMap(({ source: a, target: b }) => [a, b]));
        const { values = null, highest = 0, communities = null } = numbers && numbers.network === network ? numbers : {};
        return { linked, looks: peopleLook(look, people.map(({ id }) => id), { linked, values, highest, communities }) };
    };
});

Template.OnaNetwork.onRendered(function() {
    const instance = this;
    instance.leaveRoom = function() {
        const panel = !instance.view.isDestroyed && instance.drawing && instance.find('.ona-choices');
        if (panel) instance.drawing.setRoom({ left: instance.isWide() ? panel.offsetLeft + panel.offsetWidth : 0, top: instance.isWide() ? 0 : 52, right: 0, bottom: 0 });
    };
    instance.start();
    instance.autorun(function() {
        if (instance.phase.get() !== 'ready' || !instance.drawing) return;
        instance.drawing.show({ network: instance.network.get(), chosen: instance.chosen.get(), looks: instance.looks().looks });
        // The panels change after this
        instance.choicesOpen.get();
        const { drawing } = instance;
        Tracker.afterFlush(() => drawing.placeNames());
    });
    // The panels over the drawing: Fit leaves their column free
    instance.autorun(function() {
        if (instance.phase.get() !== 'ready') return;
        Tracker.afterFlush(instance.leaveRoom);
    });
    window.addEventListener('resize', instance.leaveRoom);
});

Template.OnaNetwork.onDestroyed(function() {
    this.stopping.abort();
    window.removeEventListener('resize', this.leaveRoom);
    if (this.drawing) this.drawing.stop();
    this.drawing = null;
});

// For the tests, and for what will be put over the drawing later: the drawing
// of the network that an element is in, or null
export function drawingOf(element) {
    const view = Blaze.getView(element, 'Template.OnaNetwork');
    return view ? view.templateInstance().drawing : null;
}

const here = () => Template.instance();
const nameOf = (instance, id) => instance.people.get().names.get(id);
const KIND = { discussions: 'ona_discussions', changes: 'ona_changes' };

Template.OnaNetwork.helpers({
    phase: () => here().phase.get(),
    network: () => here().network.get(),
    ready: () => here().phase.get() === 'ready',
    notReady: () => (here().phase.get() === 'ready' ? null : 'disabled'),
    networks: () => NETWORKS,
    pressed: (id, now) => String(id === now),
    measured: () => here().network.get() !== 'all',
    measures: () => measuresOf(here().network.get()),
    measure: () => here().measure.get(),
    sentence: () => 'ona_' + here().measure.get() + '_' + here().network.get(),
    communities: () => here().communities.get(),
    resolution: () => Tracker.nonreactive(() => here().resolution.get()),
    resolutionText: () => here().resolutionShown.get().toFixed(1),
    choicesOpen: () => (here().choicesOpen.get() ? 'open' : null),
    // What is written over the drawing
    card: function() {
        const instance = here();
        const phase = instance.phase.get();
        const waiting = instance.waiting.get();
        if (phase === 'loading') return { state: 'loading', role: 'status', busy: true, title: 'ona_loading' };
        if (phase === 'empty') return { state: 'empty', role: 'status', title: 'ona_empty', text: 'ona_empty_text' };
        const name = phase === 'problem' ? instance.problem.get() : waiting;
        if (!name) return null;
        if (name === 'calculating') return { state: 'calculating', role: 'status', busy: true, title: 'ona_calculating' };
        const key = 'ona_problem_' + name.replace(/-/g, '_');
        return { state: name, role: 'alert', title: key, text: key + '_text', again: PROBLEMS[name].again };
    },
    old: function() {
        const numbers = here().numbers.get();
        return numbers && numbers.answer && numbers.answer.old ? dayAndTime(numbers.answer.calculatedAt) : null;
    },
    made: function() {
        const numbers = here().numbers.get();
        if (!numbers || !numbers.answer) return null;
        const { calculatedAt, made_with: madeWith, cite } = numbers.answer;
        return { date: dayAndTime(calculatedAt), version: (madeWith || {}).platform_analysis || '', doi: cite, address: 'https://doi.org/' + cite };
    },
    person: function() {
        const instance = here();
        const chosen = instance.chosen.get();
        if (!chosen || !chosen.person) return null;
        const network = instance.network.get();
        const numbers = instance.numbers.get() || {};
        const about = aboutPerson(instance.people.get().lines, chosen.person, network);
        const rows = [];
        if (network !== 'all' && numbers.network === network && numbers.values) {
            rows.push({ id: numbers.measure, label: t(MEASURES.find(({ id }) => id === numbers.measure).label), value: writeNumber(numbers.measure, numbers.values[chosen.person]) });
            if (numbers.communities) rows.push({ id: 'community', label: t('ona_community'), value: numbers.communities[chosen.person] || '–' });
        }
        if (network !== 'changes') rows.push({ id: 'received', label: t('ona_received'), value: about.received }, { id: 'given', label: t('ona_given'), value: about.given });
        if (network !== 'discussions') rows.push({ id: 'changes', label: t('ona_changes'), value: about.changes });
        return {
            name: nameOf(instance, chosen.person),
            hasEdges: about.lines.length > 0,
            numbers: rows,
            otherPart: numbers.measure === 'eigenvector' && numbers.network === network && numbers.parts > 1 && !(numbers.values[chosen.person] >= 1e-9),
            period: about.period && periodText(about.period),
            linked: about.lines.map(line => ({ id: line.id, name: nameOf(instance, otherOf(line, chosen.person)), text: t(KIND[line.network]) + ', ' + line.weight }))
        };
    },
    line: function() {
        const instance = here();
        const chosen = instance.chosen.get();
        const { lines } = instance.people.get() || {};
        const line = chosen && chosen.line && lines.find(({ id }) => id === chosen.line);
        if (!line) return null;
        const [a, b] = [line.source, line.target].map(id => nameOf(instance, id));
        const sentence = (from, to, count) => (count ? [t('ona_answered_or_mentioned', { from, to, times: times(count) })] : []);
        const other = lines.find(each => each !== line && each.source === line.source && each.target === line.target && isIn(each, instance.network.get()));
        return {
            kind: KIND[line.network],
            title: t('ona_two', { one: a, other: b }),
            people: [line.source, line.target].map(id => ({ id, name: nameOf(instance, id) })),
            sentences: line.network === 'changes' ? [t('ona_changed_same', { times: times(line.weight) })] : sentence(a, b, line.there).concat(sentence(b, a, line.back)),
            dates: line.edges.map(edge => ({
                date: edge.date,
                day: day(edge.date),
                text: t(edge.interaction === 'mentioned' ? 'ona_mentioned' : edge.network === 'discussions' ? 'ona_replied' : 'ona_changed_after', { from: nameOf(instance, edge.source), to: nameOf(instance, edge.target) })
            })),
            other: other && { id: other.id, kind: KIND[other.network], weight: other.weight }
        };
    },
    legend: function() {
        const instance = here();
        const { look } = instance;
        const network = instance.network.get();
        const numbers = instance.numbers.get() || {};
        const { people, lines } = instance.people.get();
        const { linked } = instance.looks();
        const own = lines.filter(line => isIn(line, network));
        const measured = network !== 'all' && numbers.network === network && !!numbers.values;
        const outline = look.people.outline;
        const legend = {
            measured,
            lines: BOTH.filter(each => own.some(line => line.network === each)).map(each => ({
                colour: look.lines[each].normal, text: each === 'changes' ? 'ona_legend_changes' : 'ona_legend_discussions',
                dash: each === 'changes' ? look.lines.dash + ' ' + look.lines.space : 'none', arrow: each === 'discussions', end: each === 'discussions' ? 26 : 34
            })),
            weights: own.length ? legendWeights(own.reduce((most, line) => Math.max(most, line.weight), 1)).map(weight => ({ weight, width: widthOf(look, weight) })) : null,
            withoutEdges: people.length > linked.size ? { colour: look.people.withoutEdges, outline } : null,
            period: own.length ? periodText(periodOf(own)) : ''
        };
        if (measured) {
            const { measure, highest } = numbers;
            legend.title = t(numbers.communities ? 'ona_legend_size' : 'ona_legend_measure', { measure: t(MEASURES.find(({ id }) => id === measure).label) });
            legend.circles = legendValues(isWhole(measure), highest).map(value => ({
                value: writeNumber(measure, value), size: Math.round(sizeOf(look, shareOf(value, highest)) * 1.5), outline,
                colour: numbers.communities ? 'transparent' : gradientColour(look.gradient, shareOf(value, highest))
            }));
            if (numbers.communities) {
                const all = Array.from(new Set(Object.values(numbers.communities).filter(Boolean))).sort((a, b) => a - b);
                legend.communities = all.map(number => ({ number, colour: communityColour(look, number), outline }));
            }
            legend.parts = measure === 'eigenvector' && numbers.parts > 1;
        }
        return legend;
    }
});

const change = function(instance, variable, value) {
    if (variable.get() === value) return;
    variable.set(value);
    // A person stays chosen; a line only while its network is shown
    const { line } = instance.chosen.get() || {};
    if (line && !instance.people.get().lines.some(each => each.id === line && isIn(each, instance.network.get()))) instance.chosen.set(null);
    instance.update();
};

Template.OnaNetwork.events({
    'click [data-ona-network]': function(event, instance) {
        const network = event.currentTarget.dataset.onaNetwork;
        if (network === 'changes' && MEASURES.find(({ id }) => id === instance.measure.get()).directed) instance.measure.set('degree');
        change(instance, instance.network, network);
    },
    'click [data-ona-measure]': (event, instance) => change(instance, instance.measure, event.currentTarget.dataset.onaMeasure),
    'change [data-ona-communities]': (event, instance) => change(instance, instance.communities, event.currentTarget.checked),
    // While it moves only the number is written; the service is asked at the end
    'input [data-ona-resolution]': (event, instance) => instance.resolutionShown.set(Number(event.currentTarget.value)),
    'change [data-ona-resolution]': function(event, instance) {
        const resolution = Number(event.currentTarget.value);
        instance.resolutionShown.set(resolution);
        change(instance, instance.resolution, resolution);
    },
    'click [data-ona-zoom]': function(event, instance) {
        const { drawing } = instance;
        if (drawing) ({ in: drawing.zoomIn, out: drawing.zoomOut, fit: drawing.fit })[event.currentTarget.dataset.onaZoom]();
    },
    'click [data-ona-again]': (event, instance) => (instance.phase.get() === 'problem' ? instance.start() : instance.update()),
    'click [data-ona-person]': (event, instance) => instance.choose({ person: event.currentTarget.dataset.onaPerson }),
    'click [data-ona-line]': (event, instance) => instance.choose({ line: event.currentTarget.dataset.onaLine }),
    'click [data-ona-close]': (event, instance) => instance.chosen.set(null),
    // The browser would open and close it by itself, without the code knowing
    'click .ona-choices > summary': function(event, instance) {
        event.preventDefault();
        instance.choicesOpen.set(!instance.choicesOpen.get());
    },
    // The browser opens and closes this one, after the click
    'click .ona-legend > summary': function(event, instance) {
        setTimeout(() => { if (instance.drawing) instance.drawing.placeNames(); }, 50);
    }
});
