// What the view knows about a network, from the answer of its source
// (network.js says what a source is). No drawing, no texts, no Meteor: also
// used by the tests.

// One line for each pair of people and each network. source is always the
// first of the two ids, so that a line has the same id and the same curve
// whoever acted first; there and back count the edges from source to target
// and from target to source.
export function linesOf(edges) {
    const lines = new Map();
    edges.forEach(function(edge) {
        if (edge.source === edge.target) return;
        const [source, target] = [edge.source, edge.target].sort();
        const id = JSON.stringify([edge.network, source, target]);
        if (!lines.has(id)) lines.set(id, { id, network: edge.network, source, target, weight: 0, there: 0, back: 0, edges: [] });
        const line = lines.get(id);
        line.weight += 1;
        line[edge.source === source ? 'there' : 'back'] += 1;
        line.edges.push(edge);
    });
    const list = Array.from(lines.values());
    list.forEach(line => line.edges.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)));
    // Always in the same order, whatever the order of the answer
    return list.sort((a, b) => (a.id < b.id ? -1 : 1));
}

export const isIn = (line, network) => network === 'all' || line.network === network;
export const touches = (line, person) => line.source === person || line.target === person;
export const otherOf = (line, person) => (line.source === person ? line.target : line.source);

// The first and the last date of some lines, or null
export function periodOf(lines) {
    let from = null;
    let to = null;
    lines.forEach(line => line.edges.forEach(function({ date }) {
        if (from === null || date < from) from = date;
        if (to === null || date > to) to = date;
    }));
    return from === null ? null : { from, to };
}

// What there is to say about a person, in the network that is shown
export function aboutPerson(lines, person, network) {
    const own = lines.filter(line => touches(line, person) && isIn(line, network));
    const about = { received: 0, given: 0, changes: 0, lines: own, period: periodOf(own) };
    own.forEach(function(line) {
        if (line.network === 'changes') {
            about.changes += line.weight;
        } else {
            const isSource = line.source === person;
            about.given += isSource ? line.there : line.back;
            about.received += isSource ? line.back : line.there;
        }
    });
    own.sort((a, b) => b.weight - a.weight || (a.id < b.id ? -1 : 1));
    return about;
}

const WHOLE = ['degree', 'in_degree', 'out_degree'];
export const isWhole = measure => WHOLE.includes(measure);

// A number of a measure, as it is written on the screen
export function writeNumber(measure, value) {
    if (value === null || value === undefined) return '–';
    if (isWhole(measure)) return String(value);
    const digits = measure === 'pagerank' ? 3 : 2;
    const least = Math.pow(10, -digits);
    if (value < 1e-9) return '0';
    return value < least ? '<' + least.toFixed(digits) : value.toFixed(digits);
}
