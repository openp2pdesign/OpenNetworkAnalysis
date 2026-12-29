// The parts of the network that need no app: the lines, the numbers, the
// looks, the places and the names. Run by bin/check-product (node --test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { linesOf, aboutPerson, periodOf, writeNumber } from '../ui/network/data.js';
import { gradientColour, peopleLook, legendValues, legendWeights } from '../ui/network/appearance.js';
import { placePeople } from '../ui/network/place.js';
import { chooseNames } from '../ui/network/names.js';
import { networkLook as look } from '../ui/network_look.js';

const edge = (network, source, target, date) => ({ id: network + source + target + date, network, source, target, directed: network === 'discussions', interaction: 'mentioned', date });
const EDGES = [edge('discussions', 'ben', 'anna', '2026-03-02'), edge('discussions', 'anna', 'ben', '2026-03-05'), edge('discussions', 'ben', 'anna', '2026-03-04'),
    edge('changes', 'ben', 'anna', '2026-03-03'), edge('discussions', 'anna', 'anna', '2026-03-09')];

test('one line for each pair and network, with its two directions', function() {
    const lines = linesOf(EDGES);
    assert.equal(lines.length, 2);
    const talk = lines.find(line => line.network === 'discussions');
    assert.deepEqual([talk.source, talk.target, talk.weight, talk.there, talk.back], ['anna', 'ben', 3, 1, 2]);
    assert.deepEqual(talk.edges.map(({ date }) => date), ['2026-03-05', '2026-03-04', '2026-03-02']);
    assert.deepEqual(linesOf(EDGES.slice().reverse()).map(({ id }) => id), lines.map(({ id }) => id));
});
test('what there is to say about a person', function() {
    const lines = linesOf(EDGES);
    const all = aboutPerson(lines, 'anna', 'all');
    assert.deepEqual([all.received, all.given, all.changes, all.lines.length], [2, 1, 1, 2]);
    const changes = aboutPerson(lines, 'anna', 'changes');
    assert.deepEqual([changes.received, changes.given, changes.changes], [0, 0, 1]);
    assert.deepEqual(all.period, { from: '2026-03-02', to: '2026-03-05' });
    assert.equal(periodOf([]), null);
});
test('how numbers are written', function() {
    assert.deepEqual([writeNumber('degree', 3), writeNumber('closeness', 0.456), writeNumber('closeness', 0.001), writeNumber('pagerank', 0.0123), writeNumber('pagerank', 0.0001), writeNumber('eigenvector', 1e-15), writeNumber('degree', null)],
        ['3', '0.46', '<0.01', '0.012', '<0.001', '0', '–']);
});
test('colours, sizes and the legend', function() {
    assert.equal(gradientColour(look.gradient, 0), '#ffffcc');
    assert.equal(gradientColour(look.gradient, 0.25), '#a1dab4');
    assert.equal(gradientColour(look.gradient, 1), '#253494');
    const linked = new Set(['a', 'b']);
    const same = peopleLook(look, ['a', 'b', 'c'], { linked, values: null, highest: 0, communities: null });
    assert.deepEqual([same.get('a').colour, same.get('b').size, same.get('c').colour], [look.people.same, look.sizes.same, look.people.withoutEdges]);
    const measured = peopleLook(look, ['a', 'b'], { linked, values: { a: 4, b: 0 }, highest: 4, communities: { a: 9, b: 1 } });
    assert.deepEqual([measured.get('a').size, measured.get('b').size], [look.sizes.largest, look.sizes.smallest]);
    assert.equal(measured.get('a').colour, look.communities[0]);
    assert.deepEqual([legendValues(true, 14), legendValues(true, 1), legendValues(false, 0), legendWeights(1), legendWeights(9)], [[0, 7, 14], [0, 1], [0], [1], [1, 5, 9]]);
});

// People in groups, a pair on its own, and some without edges
const invented = function(count) {
    const people = Array.from({ length: count }, (_, i) => 'p' + String(i).padStart(4, '0'));
    const linked = people.slice(0, count - 5);
    const lines = [];
    linked.forEach((id, i) => [1, 2, 5, 11].forEach(function(step) {
        if (i + step < linked.length - 2 && i % step === 0) lines.push({ id: id + step, network: step % 2 ? 'discussions' : 'changes', source: id, target: linked[i + step], weight: 1 + i % 4 });
    }));
    lines.push({ id: 'pair', network: 'changes', source: linked[linked.length - 2], target: linked[linked.length - 1], weight: 2 });
    return { people, lines };
};
for (const count of [12, 30, 120]) {
    test('places of ' + count + ' people: always the same, room for the largest circles', async function() {
        const { people, lines } = invented(count);
        const { places, unit, box } = await placePeople({ people, lines }, { largest: 26 });
        const again = await placePeople({ people: people.slice().reverse(), lines: lines.slice().reverse() }, { largest: 26 });
        assert.deepEqual(Array.from(again.places).sort(), Array.from(places).sort());
        assert.equal(places.size, count);
        const linked = people.slice(0, count - 5).map(id => places.get(id));
        let nearest = Infinity;
        linked.forEach((a, i) => linked.slice(i + 1).forEach(b => { nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.y - b.y)); }));
        assert.ok(nearest >= 52 * unit, 'nearest ' + nearest);
        for (const { x, y } of places.values()) assert.ok(x >= box.x[0] && x <= box.x[1] && y >= box.y[0] && y <= box.y[1]);
        // Who has no edges is outside, on the ring, and not on somebody else
        people.slice(count - 5).forEach(id => linked.forEach(p => assert.ok(Math.hypot(p.x - places.get(id).x, p.y - places.get(id).y) > 26 * unit)));
    });
}
test('no edges at all: everybody has a place', async function() {
    const { places } = await placePeople({ people: ['a', 'b', 'c'], lines: [] }, { largest: 26 });
    assert.equal(new Set(Array.from(places.values(), p => p.x.toFixed(2) + ' ' + p.y.toFixed(2))).size, 3);
});

test('names never cover each other or a circle; the first ones win; the chosen one is always there', function() {
    const people = Array.from({ length: 60 }, (_, i) => ({ id: 'n' + i, x: 30 + (i * 73) % 340, y: 30 + (i * 41) % 240, radius: 6 + i % 9, text: 'name ' + i, wide: 44, always: i === 59 }));
    const names = chooseNames(people, { width: 400, height: 300, line: 15 });
    assert.ok(names.length > 10 && names.length < 60);
    assert.equal(names[0].id, 'n0');
    assert.ok(names.some(({ id }) => id === 'n59'));
    const meets = (a, b) => a.x - a.w < b.x + b.w && b.x - b.w < a.x + a.w && a.y - a.h < b.y + b.h && b.y - b.h < a.y + a.h;
    const boxes = names.filter(({ id }) => id !== 'n59').map(({ x, y }) => ({ x, y, w: 21.9, h: 7.4 }));
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => assert.ok(!meets(a, b))));
    // Nothing under a panel
    const panel = { left: 0, top: 0, right: 200, bottom: 300 };
    const beside = chooseNames(people, { width: 400, height: 300, line: 15, covers: [panel] }).filter(({ id }) => id !== 'n59');
    assert.ok(beside.length > 3 && beside.every(({ x }) => x - 21.9 >= 200));
    // From the middle of a circle to the nearest point of a name
    const away = (a, p) => Math.hypot(Math.max(0, Math.abs(p.x - a.x) - a.w), Math.max(0, Math.abs(p.y - a.y) - a.h));
    boxes.forEach(a => people.forEach(p => assert.ok(away(a, p) >= p.radius - 0.1)));
});
